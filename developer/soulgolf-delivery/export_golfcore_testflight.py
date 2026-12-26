"""Export the approved scorecards that match published layouts for private app delivery."""
import argparse
from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import Path
import sqlite3
from urllib.parse import urlsplit

from national_course_packs import collect_national_packs, encoded
from publish_national_course_packs import Delivery, read_credentials, validate_status

SCHEMA = 'soulgolf-golfcore-scorecard-v1'
GROUPS = {'f': 'female', 'female': 'female', 'women': 'female',
          'm': 'male', 'male': 'male', 'men': 'male'}
APPROVED_ROWS = """
    SELECT h.course_id, h.tee_name, h.gender, h.position, h.yards, h.par, h.stroke_index,
           h.rating, h.slope, h.published_tee_yards, h.source_url
    FROM golfcore_reviewed_tee_holes h
    JOIN golfcore_approved_links a USING (course_id, slug)
    JOIN golfcore_layout_review r USING (course_id, slug, layout_idx)
    WHERE r.status='approved' AND r.scorecard_status='complete rated'
    ORDER BY h.course_id, h.tee_name, h.gender, h.position
"""


def in_range(value, lo, hi):
    return isinstance(value, int) and lo <= value <= hi


def source_link(value):
    url = urlsplit(value or '')
    return (url.scheme == 'https' and url.netloc == 'www.golfcore.org'
            and url.path.startswith('/courses/') and len(url.path) > len('/courses/')
            and not url.query and not url.fragment and len(value) <= 500)


def approved_cards(connection, eligible):
    rows = defaultdict(lambda: defaultdict(list))
    for row in connection.execute(APPROVED_ROWS):
        if row[0] in eligible:
            rows[row[0]][(row[1], row[2])].append(row[3:])
    cards, held = {}, Counter()
    for course_id, tees in rows.items():
        identity = eligible[course_id]
        count = identity['physicalHoles']
        sources = {row[-1] for holes in tees.values() for row in holes}
        if len(sources) != 1 or not source_link(next(iter(sources))):
            held['source link'] += 1
            continue
        if len(tees) > 40:
            held['tee count'] += 1
            continue
        result = []
        labels = set()
        for (name, gender), holes in tees.items():
            group = GROUPS.get((gender or '').casefold())
            label = ((name or '').lower(), group)
            if not name or not name.strip() or len(name) > 100 or not group or label in labels:
                held['tee identity'] += 1
                break
            labels.add(label)
            position, yards, pars, indexes = list(zip(*holes))[:4]
            rating, slope, total = holes[0][4:7]
            if (list(position) != list(range(1, count + 1))
                or any(not in_range(y, 1, 1100) for y in yards)
                or any(not in_range(p, 3, 6) for p in pars)
                or any(not in_range(i, 1, count) for i in indexes)
                or len(set(indexes)) != count or sum(yards) != total
                or not in_range(total, 9, 20_000)
                or rating is not None and not 20 <= rating <= 90
                or slope is not None and not in_range(slope, 55, 155)):
                held['tee and hole facts'] += 1
                break
            result.append(dict(name=name, group=group, courseRating=rating, slopeRating=slope,
                               totalYards=total, holes=[dict(number=n, yards=y, par=p, handicap=i)
                                                       for n, y, p, i in zip(position, yards, pars, indexes)]))
        else:
            public_id = identity['publicCourseId']
            cards[public_id] = dict(schema=SCHEMA, provider='GolfCore', id=public_id,
                                    courseId=course_id, physicalHoles=count, sourceURL=next(iter(sources)),
                                    tees=result)
    return cards, held


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--database', required=True, type=Path)
    parser.add_argument('--state-directory', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path, help='A new private directory outside the repository')
    args = parser.parse_args()
    output = args.output.resolve()
    if Path(__file__).resolve().parents[2] in output.parents:
        raise SystemExit('Use an output directory outside the source repository')
    live = Delivery(read_credentials(args.state_directory / 'credentials.json')).call('status')
    published = validate_status(live)
    packs, _ = collect_national_packs(args.database)
    eligible = {pack['identity']['courseId']: pack['identity'] for public_id, pack in packs.items()
                if published.get(public_id) == pack['revision'] and pack['scorecardStatus'] == 'missing'}
    with sqlite3.connect(args.database.resolve().as_uri() + '?mode=ro', uri=True) as connection:
        cards, held = approved_cards(connection, eligible)
    if not cards:
        raise SystemExit('No eligible GolfCore scorecards to deliver')
    revision = sha256(encoded(cards)).hexdigest()
    output.mkdir(mode=0o700)
    directory = output / revision
    directory.mkdir(mode=0o700)
    shards = {prefix: {} for prefix in '0123456789abcdef'}
    for public_id, card in cards.items():
        shards[public_id[0]][public_id] = card
    for prefix, shard in shards.items():
        data = encoded(shard)
        if len(data) > 1_500_000:
            raise SystemExit('A private scorecard shard exceeds the content service limit')
        (directory / (prefix + '.json')).write_bytes(data)
    (output / 'current.json').write_bytes(encoded(dict(schemaVersion=1, revision=revision)))
    print(encoded(dict(cards=len(cards), held=dict(held), revision=revision,
                       catalogueRevision=live['revision'])).decode())


if __name__ == '__main__':
    main()
