"""Read the national SQLite catalogue and publish changed verified V2 packages.

The scoped local credential can stage and publish only this separate catalogue.
No source database writes or provider calls occur in this process.
"""

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import fcntl
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, HTTPRedirectHandler, build_opener

from national_course_packs import UnavailableCourse, collect_national_packs, encoded


ENDPOINT = "https://rhkaerduobytsmezllpe.supabase.co/functions/v1/soulgolf-national-v2"
REPO = Path(__file__).resolve().parents[2]
DIGEST = re.compile(r"[a-f0-9]{64}")
UUID = re.compile(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}")


def read_credentials(path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise RuntimeError("Publisher credential permissions are invalid")
    credentials = json.loads(path.read_bytes())
    if not re.fullmatch(r"[A-Za-z0-9_-]{43,128}", credentials.get("publisherToken", "")):
        raise RuntimeError("Publisher credential is invalid")
    if not re.fullmatch(r"sb_publishable_[A-Za-z0-9_-]+", credentials.get("publishableKey", "")):
        raise RuntimeError("Development API configuration is invalid")
    return credentials


class Delivery:
    def __init__(self, credentials):
        self.headers = {"Content-Type": "application/json", "Accept": "application/json",
                        "apikey": credentials["publishableKey"],
                        "X-SoulGolf-Publisher-Token": credentials["publisherToken"]}

    class NoRedirect(HTTPRedirectHandler):
        def redirect_request(self, *args, **kwargs):
            return None

    def call(self, action, fields=None):
        body = encoded({"action": action, **(fields or {})})
        for attempt in range(3):
            try:
                request = Request(ENDPOINT, data=body, headers=self.headers, method="POST")
                with build_opener(self.NoRedirect()).open(request, timeout=40) as response:
                    if response.geturl() != ENDPOINT:
                        raise RuntimeError("Unexpected catalogue endpoint redirect")
                    return json.loads(response.read(7_000_001))
            except HTTPError as error:
                if error.code not in (429, 500, 502, 503, 504) or attempt == 2:
                    raise RuntimeError(f"Catalogue {action} failed with HTTP {error.code}") from None
            except (URLError, TimeoutError):
                if attempt == 2:
                    raise RuntimeError(f"Catalogue {action} timed out") from None
            time.sleep(2 ** attempt)
        raise RuntimeError("Catalogue call did not complete")


def validate_status(status):
    if not isinstance(status, dict) or not isinstance(status.get("revision"), str) or not DIGEST.fullmatch(status["revision"]):
        raise RuntimeError("Invalid published catalogue status")
    courses = status.get("courses")
    if not isinstance(courses, dict) or not all(isinstance(key, str) and isinstance(value, str) and UUID.fullmatch(key) and DIGEST.fullmatch(value)
                                               for key, value in courses.items()):
        raise RuntimeError("Invalid published course revisions")
    return courses


def stage_rows(packs):
    rows = []
    for public_id, pack in packs.items():
        payload = encoded(pack)
        rows.append({"courseId": public_id, "revision": pack["revision"],
                     "sha256": sha256(payload).hexdigest(), "payload": payload.decode()})
    return rows


def validate_changed(rows, state_directory):
    if not rows:
        return [], []
    with tempfile.NamedTemporaryFile(dir=state_directory, prefix="validate-", delete=True) as handle:
        handle.write(encoded(rows))
        handle.flush()
        result = subprocess.run(["/usr/local/bin/node", "tools/validateNationalDelivery.mjs", handle.name],
                                cwd=REPO / "mobile-app", capture_output=True, check=True, timeout=240)
    checked = json.loads(result.stdout)
    accepted = set(checked["accepted"])
    excluded = checked["excluded"]
    if accepted | {item["id"] for item in excluded} != {row["courseId"] for row in rows} or accepted & {item["id"] for item in excluded}:
        raise RuntimeError("Client validation did not account for every changed course")
    return [row for row in rows if row["courseId"] in accepted], excluded


def batches(rows):
    batch, length = [], 0
    for row in rows:
        size = len(encoded(row))
        if batch and (len(batch) == 20 or length + size > 600_000):
            yield batch
            batch, length = [], 0
        batch.append(row)
        length += size
    if batch:
        yield batch


def publish(database, state_directory, delivery):
    current = delivery.call("status")
    old = validate_status(current)
    packs, exclusions = collect_national_packs(database)
    changed = {key: pack for key, pack in packs.items() if old.get(key) != pack["revision"]}
    rows, rejected = validate_changed(stage_rows(changed), state_directory)
    for item in rejected:
        del packs[item["id"]]
        exclusions[item["reason"]] += 1
    if not packs:
        raise RuntimeError("No validated course packages are available for publication")
    revisions = {key: pack["revision"] for key, pack in packs.items()}
    generation = sha256(encoded(revisions)).hexdigest()
    if revisions == old:
        result = {"result": "unchanged", "revision": current["revision"],
                  "courseCount": current["courseCount"], "holeCount": current["holeCount"]}
    else:
        def stage(batch):
            response = delivery.call("stage", {"packs": batch})
            if response != {"staged": len(batch)}:
                raise RuntimeError("The catalogue did not acknowledge the complete course batch")

        with ThreadPoolExecutor(max_workers=4) as pool:
            list(pool.map(stage, batches(rows)))
        result = delivery.call("publish", {"expectedRevision": current["revision"], "revision": generation,
                                             "courses": revisions})
        if result.get("result") not in ("published", "unchanged") or result.get("revision") != generation:
            raise RuntimeError("Catalogue publication was not confirmed")
    if result["courseCount"] != len(packs) or result["holeCount"] != sum(pack["identity"]["physicalHoles"] for pack in packs.values()):
        raise RuntimeError("Published course totals differ from verified data")
    return {**result, "changedCourseCount": len(rows), "removedCourseCount": len(set(old)-set(revisions)),
             "scorecards": dict(Counter(pack["scorecardStatus"] for pack in packs.values())),
             "excluded": dict(exclusions)}


def write_status(directory, status):
    # The atomic local status file is also usable by the owner's import dashboard.
    status = {"checkedAt": datetime.now(timezone.utc).isoformat(), **status}
    with tempfile.NamedTemporaryFile(dir=directory, prefix=".status-", delete=False) as handle:
        handle.write(encoded(status))
        temporary = Path(handle.name)
    os.replace(temporary, directory / "last-run.json")
    print(json.dumps(status), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path, required=True)
    parser.add_argument("--state-directory", type=Path, required=True)
    args = parser.parse_args()
    directory = args.state_directory.resolve()
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    with (directory / "publish.lock").open("a") as lock:
        try:
            fcntl.flock(lock.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return 0
        try:
            credentials = read_credentials(directory / "credentials.json")
            write_status(directory, publish(args.database, directory, Delivery(credentials)))
        except (RuntimeError, UnavailableCourse, ValueError, OSError, subprocess.SubprocessError) as error:
            # Never write request bodies, credentials or subprocess output to the status file.
            code = str(error) if type(error) is RuntimeError else type(error).__name__
            write_status(directory, {"result": "error", "error": code})
            return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
