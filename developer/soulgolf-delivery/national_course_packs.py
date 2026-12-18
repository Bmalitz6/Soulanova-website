"""Read-only V2 course delivery from the merged national SQLite database.

The local development HTTP adapter serves independent OSM geometry and reviewed
club scorecards. GolfCore's private application cache and provider keys never
enter the downloadable course package.
"""

import argparse
from base64 import b64encode
from collections import Counter
import gzip
from hashlib import sha256
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import math
import os
from pathlib import Path
import re
import sqlite3
import tempfile
from urllib.parse import urlparse


SCHEMA = "soulgolf-national-course-pack-v1"
PUBLIC_ID = re.compile(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}")
GEOMETRY_CREDIT = "© OpenStreetMap contributors · ODbL 1.0 · via FairwayMapper"
MAX_PACK_BYTES = 512_000
SNAPSHOT_SCHEMA = "soulgolf-national-testflight-snapshot-v1"


class UnavailableCourse(Exception):
    """The exact layout has no complete eligible V2 map package."""


def connect(database):
    connection = sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True, timeout=5)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA query_only=ON")
    return connection


def encoded(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":"), sort_keys=True).encode()


def coordinate(point):
    return (isinstance(point, list) and len(point) == 2
            and all(type(n) in (int, float) and math.isfinite(n) for n in point)
            and -180 <= point[0] <= 180 and -85 <= point[1] <= 85)


def meters(a, b):
    lat1, lat2 = math.radians(a[1]), math.radians(b[1])
    dy = lat2 - lat1
    dx = math.radians(b[0] - a[0])
    value = math.sin(dy / 2)**2 + math.cos(lat1) * math.cos(lat2) * math.sin(dx / 2)**2
    return 6_371_000 * 2 * math.asin(min(1.0, math.sqrt(value)))


def inside_ring(point, ring):
    inside = False
    x, y = point
    for a, b in zip(ring, ring[1:]):
        if (a[1] > y) != (b[1] > y) and x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]:
            inside = not inside
    return inside


def near_edge(point, ring, tolerance=0.75):
    sx = 111_195 * math.cos(math.radians(point[1]))
    sy = 111_195
    for a, b in zip(ring, ring[1:]):
        ax, ay = (a[0] - point[0]) * sx, (a[1] - point[1]) * sy
        dx, dy = (b[0] - a[0]) * sx, (b[1] - a[1]) * sy
        length = dx * dx + dy * dy
        if length == 0:
            continue
        t = min(1, max(0, -(ax * dx + ay * dy) / length))
        if math.hypot(ax + t * dx, ay + t * dy) <= tolerance:
            return True
    return False


def green_contains(point, rings):
    if not (inside_ring(point, rings[0]) or near_edge(point, rings[0])):
        return False
    return not any(inside_ring(point, ring) and not near_edge(point, ring) for ring in rings[1:])


def local_geometry(row):
    path = json.loads(row["route_coordinates_json"])
    rings = json.loads(row["green_polygon_json"])
    tee = [row["tee_longitude"], row["tee_latitude"]]
    reference = [row["green_longitude"], row["green_latitude"]]
    targets = {key: [row[f"{key}_longitude"], row[f"{key}_latitude"]] for key in ("front", "center", "back")}
    if (not 2 <= len(path) <= 4096 or not all(map(coordinate, path)) or path[0] != tee or path[-1] != reference
            or not 10 <= meters(tee, reference) <= 1100
            or not 10 <= sum(meters(a, b) for a, b in zip(path, path[1:])) <= 1600
            or not re.fullmatch(r"way/[1-9]\d*", row["osm_route"] or "")):
        raise UnavailableCourse("Playing route requires review")
    if (not isinstance(rings, list) or not rings or len(rings) > 32
            or any(not isinstance(ring, list) or len(ring) < 4 or ring[0] != ring[-1]
                   or not all(map(coordinate, ring)) for ring in rings)
            or sum(len(ring) for ring in rings) > 4096
            or not green_contains(reference, rings)
            or not all(coordinate(point) and meters(reference, point) <= 150 and green_contains(point, rings)
                       for point in targets.values())
            or not 1 <= meters(targets["front"], targets["back"]) <= 150):
        raise UnavailableCourse("Green targets require review")
    return {"number": row["hole_no"], "osmRoute": row["osm_route"], "path": path,
            "green": {**targets, "polygon": rings, "reference": targets["center"], "tee": tee},
            "routeSourceId": row["geometry_source_id"], "greenSourceId": row["green_source_id"]}


def category(value):
    value = str(value or "").lower().strip()
    return {"men": "male", "male": "male", "m": "male", "women": "female", "female": "female",
            "ladies": "female", "f": "female"}.get(value)


def source_link(value):
    parsed = urlparse(value or "")
    return parsed.scheme == "https" and bool(parsed.netloc) and not parsed.username and not parsed.password


def considered_card(row, hole_count, connection):
    group = category(row["rating_category"])
    if not group or not row["tee_name"] or not source_link(row["source_url"]):
        return None
    holes = connection.execute("""SELECT position,yards,par,stroke_index FROM soulgolf_tee_hole_data
          WHERE course_id=? AND source_type=? AND tee_key=? ORDER BY position""",
          (row["course_id"], row["source_type"], row["tee_key"])).fetchall()
    if (len(holes) != hole_count or [h["position"] for h in holes] != list(range(1, hole_count + 1))
            or any(type(h["yards"]) is not int or not 1 <= h["yards"] <= 1100 or type(h["par"]) is not int
                   or not 3 <= h["par"] <= 6 or type(h["stroke_index"]) is not int for h in holes)
            or {h["stroke_index"] for h in holes} != set(range(1, hole_count + 1))
            or row["yards"] != sum(h["yards"] for h in holes) or row["par"] != sum(h["par"] for h in holes)):
        return None
    rating, slope = row["rating"], row["slope"]
    if hole_count == 9 and row["rating_basis_holes"] != 9:
        rating = slope = None
    if rating is not None and (type(rating) not in (float, int) or not 20 <= rating <= 90):
        return None
    if slope is not None and (type(slope) is not int or not 55 <= slope <= 155):
        return None
    tee = {"name": row["tee_name"], "group": group, "courseRating": rating, "slopeRating": slope,
           "totalYards": row["yards"], "holes": [{"number": h["position"], "yards": h["yards"], "par": h["par"],
                                                "handicap": h["stroke_index"]} for h in holes]}
    return tee


def independently_reviewed(connection, row):
    if row["source_type"] == "local club":
        review = connection.execute("""SELECT review_state,use_state,complete_scorecard FROM soulgolf_local_club_tees
             WHERE course_id=? AND tee_id=?""", (row["course_id"], row["tee_key"])).fetchone()
        return bool(review and review["complete_scorecard"] and review["use_state"] == "club_snapshot" and
                    (re.fullmatch(r"Club card; 20\d{2}", review["review_state"] or "") or
                     review["review_state"] == "Build 243 verified hole facts; rating and slope unavailable"))
    if row["source_type"] == "master":
        return row["review_status"] == "Official club or municipal scorecard" and bool(row["document_date"])
    if row["source_type"] == "research":
        review = connection.execute("""SELECT scorecard_coverage,validation_note FROM research_tees
             WHERE course_id=? AND research_tee_id=?""", (row["course_id"], row["tee_key"])).fetchone()
        return (row["review_status"] == "Complete official rated scorecard" and review is not None
                and review["scorecard_coverage"] == "Complete hole facts" and not review["validation_note"])
    return False


def independent_scorecard(connection, course, hole_count):
    groups = {}
    complete_reference = False
    cards = connection.execute("""SELECT * FROM soulgolf_tee_cards WHERE course_id=?
                          AND source_type IN ('local club','master','research')
                          ORDER BY source_url,tee_name,rating_category,tee_key""", (course["course_id"],))
    for row in cards:
        tee = considered_card(row, hole_count, connection)
        if tee is None:
            continue
        if not independently_reviewed(connection, row):
            complete_reference = True
            continue
        key = (tee["name"].casefold(), tee["group"])
        group = groups.setdefault(row["source_url"], {"tees": {}, "date": row["document_date"]})
        if key in group["tees"] and group["tees"][key] != tee:
            return None, "review-needed"
        group["tees"][key] = tee
    if not groups:
        return None, "review-needed" if complete_reference else "missing"
    # Do not combine unrelated versions into a new tee set. Identical facts
    # can be corroborated by another source without duplicating their tees.
    versions = list(groups.items())
    if any(group["tees"] != versions[0][1]["tees"] for _, group in versions[1:]):
        return None, "review-needed"
    url, card = max(versions, key=lambda entry: (entry[1]["date"] or "", entry[0]))
    return {"provider": "ClubScorecard", "id": course["directory_id"].lower(), "sourceURL": url,
            "attribution": f"{course['club']} · published scorecard", "documentDate": card["date"],
            "tees": list(card["tees"].values())}, "published"


COURSE_ROWS = """SELECT c.course_id,c.club,c.layout,c.directory_id,c.directory_name,
    c.city,c.state,c.country,c.zip_directory,c.club_review,v.physical_holes,v.complete_numbered_gps,
    v.embedded_routes,v.green_targets FROM courses c JOIN soulgolf_course_coverage v USING (course_id)"""


def pack_for_course(connection, course):
    public_id = course["directory_id"].lower()
    if not PUBLIC_ID.fullmatch(public_id):
        raise UnavailableCourse("Invalid public layout ID")
    count = course["physical_holes"]
    if (course["country"] != "US" or course["club_review"] == "Not active" or count not in (9, 18)
            or not course["complete_numbered_gps"] or course["embedded_routes"] != count
            or course["green_targets"] != count or not all(course[key] for key in ("directory_name", "city", "state"))):
        raise UnavailableCourse("Complete verified layout geometry is unavailable")
    records = connection.execute("""SELECT h.*,r.verification FROM soulgolf_course_holes h
        JOIN soulgolf_local_routes r USING (course_id,hole_no) WHERE h.course_id=? ORDER BY h.hole_no""",
        (course["course_id"],)).fetchall()
    if [row["hole_no"] for row in records] != list(range(1, count + 1)):
        raise UnavailableCourse("Numbered hole sequence does not match the layout")
    holes = [local_geometry(row) for row in records]
    source_ids = {hole[key] for hole in holes for key in ("routeSourceId", "greenSourceId")}
    sources = {}
    for source_id in sorted(source_ids):
        source = connection.execute("SELECT * FROM soulgolf_local_sources WHERE source_id=?", (source_id,)).fetchone()
        if not source or not source["source_rights"].startswith("ODbL-1.0"):
            raise UnavailableCourse("Map source is not approved for independent delivery")
        sources[source_id] = {"url": source["uri"], "date": source["document_date"], "sha256": source["sha256"],
                              "attribution": source["source_rights"]}
    scorecard, status = independent_scorecard(connection, course, count)
    pack = {"schema": SCHEMA, "identity": {"publicCourseId": public_id, "courseId": course["course_id"],
            "name": course["directory_name"], "city": course["city"], "state": course["state"],
            "countryCode": "US", "postalCode": str(course["zip_directory"] or ""), "physicalHoles": count},
            "geometry": {"license": "ODbL-1.0", "attribution": GEOMETRY_CREDIT,
                         "sourceURL": "https://www.openstreetmap.org/copyright", "sources": sources, "holes": holes},
            "scorecardStatus": status, "scorecard": scorecard}
    pack["revision"] = sha256(encoded(pack)).hexdigest()
    if len(encoded(pack)) > MAX_PACK_BYTES:
        raise UnavailableCourse("Course package exceeds the development client size limit")
    return pack


def course_pack(database, public_id):
    if not isinstance(public_id, str) or not PUBLIC_ID.fullmatch(public_id):
        raise UnavailableCourse("Invalid public layout ID")
    connection = connect(database)
    try:
        connection.execute("BEGIN")
        matches = connection.execute(COURSE_ROWS + " WHERE lower(c.directory_id)=?", (public_id,)).fetchall()
        if len(matches) != 1:
            raise UnavailableCourse("Exact course layout is unavailable")
        return pack_for_course(connection, matches[0])
    finally:
        connection.close()


def collect_national_packs(database):
    """Return independent, eligible packages from one consistent read-only database snapshot."""
    connection = connect(database)
    packs, excluded = {}, Counter()
    try:
        connection.execute("BEGIN")
        directory_counts = Counter(row[0] for row in connection.execute(
            "SELECT lower(directory_id) FROM courses WHERE directory_id IS NOT NULL"))
        candidates = connection.execute(COURSE_ROWS + """ WHERE c.country='US' AND coalesce(c.club_review,'')!='Not active'
           AND v.physical_holes IN (9,18) AND v.complete_numbered_gps=1
           AND v.embedded_routes=v.physical_holes AND v.green_targets=v.physical_holes
           AND c.directory_id IS NOT NULL ORDER BY lower(c.directory_id)""").fetchall()
        for course in candidates:
            public_id = course["directory_id"].lower()
            if directory_counts[public_id] != 1:
                excluded["Ambiguous directory identity"] += 1
                continue
            try:
                pack = pack_for_course(connection, course)
                if len({hole["osmRoute"] for hole in pack["geometry"]["holes"]}) != pack["identity"]["physicalHoles"]:
                    raise UnavailableCourse("Duplicate playing route")
            except UnavailableCourse as error:
                excluded[str(error)] += 1
                continue
            except (TypeError, ValueError, KeyError):
                excluded["Malformed source observation"] += 1
                continue
            packs[public_id] = pack
    finally:
        connection.close()
    if not packs:
        raise UnavailableCourse("No eligible course packages in the national database")
    return packs, excluded


def export_internal_snapshot(database, output):
    """Create a private, compressed copy of every eligible layout at one read-only database revision."""
    courses, excluded = collect_national_packs(database)
    holes = sum(pack["identity"]["physicalHoles"] for pack in courses.values())
    scorecards = Counter(pack["scorecardStatus"] for pack in courses.values())
    packs = {public_id: b64encode(gzip.compress(encoded(pack), mtime=0)).decode("ascii")
             for public_id, pack in courses.items()}
    snapshot = {"schema": SNAPSHOT_SCHEMA, "snapshotId": sha256(encoded(packs)).hexdigest(), "packs": packs}
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=output.parent, prefix=".snapshot-", delete=False) as handle:
        temporary = Path(handle.name)
        handle.write(encoded(snapshot))
    os.replace(temporary, output)
    print(json.dumps({"snapshotId": snapshot["snapshotId"], "courses": len(packs), "holes": holes,
                      "scorecards": scorecards, "excluded": excluded, "bytes": output.stat().st_size}))


def serve(database, port):
    class Handler(BaseHTTPRequestHandler):
        def send_json(self, status, value):
            body = encoded(value)
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            if self.path == "/health":
                self.send_json(200, {"ok": True, "schema": SCHEMA})
                return
            match = re.fullmatch(r"/v2/course-packs/([a-f0-9-]{36})", self.path)
            if not match:
                self.send_json(404, {"error": "not-found"})
                return
            try:
                self.send_json(200, course_pack(database, match[1]))
            except UnavailableCourse:
                self.send_json(404, {"error": "course-unavailable"})
            except (sqlite3.Error, ValueError, TypeError, KeyError):
                self.send_json(503, {"error": "course-data-unavailable"})

    # Development preview only. The eventual hosted member path must apply the
    # app's existing authenticated membership and source permissions checks.
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print(f"National course preview listening at http://127.0.0.1:{server.server_port}", flush=True)
    server.serve_forever()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path, required=True)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--course")
    mode.add_argument("--snapshot", type=Path)
    mode.add_argument("--serve", action="store_true")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    if args.serve:
        serve(args.database, args.port)
    elif args.snapshot:
        export_internal_snapshot(args.database, args.snapshot)
    else:
        print(encoded(course_pack(args.database, args.course)).decode())


if __name__ == "__main__":
    main()
