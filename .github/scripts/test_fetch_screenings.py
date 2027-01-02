"""python -m unittest discover -s .github/scripts"""

import json
import tempfile
import unittest
from datetime import datetime

import fetch_screenings as fs


def film(title, year, director, imdb_id="tt0000001"):
    return {"imdbID": imdb_id, "title": title, "year": year, "director": director}


def match(ours, showing, details=None):
    showing = {"start": "2027-01-17T19:00:00-08:00", "url": "https://x", **showing}
    return fs.match_showings([showing], [ours], details)


class Matching(unittest.TestCase):
    def test_remake_is_told_apart_by_director_and_year(self):
        ours = film("Scarface", "1932", "Howard Hawks, Richard Rosson")
        self.assertEqual(match(ours, {"title": "Scarface", "director": "Brian De Palma"}), ([], []))
        self.assertEqual(match(ours, {"title": "Scarface", "year": 1983}), ([], []))
        self.assertEqual(len(match(ours, {"title": "Scarface", "director": "Howard Hawks"})[0]), 1)

    def test_same_director_remake_is_told_apart_by_year(self):
        ours = film("The Man Who Knew Too Much", "1956", "Alfred Hitchcock")
        showing = {"title": "The Man Who Knew Too Much", "director": "Alfred Hitchcock"}
        self.assertEqual(match(ours, {**showing, "year": 1934}), ([], []))
        self.assertEqual(len(match(ours, {**showing, "year": 1956})[0]), 1)

    def test_late_release_date_does_not_rule_a_film_out(self):
        ours = film("Army of Shadows", "1969", "Jean-Pierre Melville")
        showing = {"title": "Army of Shadows", "director": "Jean-Pierre Melville",
                   "year": 2006, "year_is_release": True}
        self.assertEqual(len(match(ours, showing)[0]), 1)

    def test_title_alone_is_a_warning(self):
        matched, warnings = match(film("Naked", "1993", "Mike Leigh"), {"title": "Naked"})
        self.assertEqual(matched, [])
        self.assertEqual(len(warnings), 1)

    def test_double_feature_and_decorations(self):
        ours = film("The Thing", "1982", "John Carpenter")
        for title in ("The Thing (1982) in 35mm", "They Live / The Thing", "Thing + Christine"):
            self.assertEqual(len(match(ours, {"title": title, "year": 1982})[0]), 1, title)

    def test_weaker_evidence(self):
        ours = {**film("Get Carter", "1971", "Mike Hodges"), "runtime": "112 min"}
        for facts, count in (({"runtime": 111}, 1), ({"runtime": 102}, 0),
                             ({"text": "Mike Hodges' gangster classic"}, 1),
                             ({"year": 2000, "year_is_release": True}, 0)):
            self.assertEqual(len(match(ours, {"title": "Get Carter", **facts})[0]), count, facts)
        self.assertEqual(match(ours, {"title": "Get Carter (2000)", "runtime": 112}), ([], []))

    def test_details_are_fetched_only_for_a_title_match(self):
        calls = []

        def details(url, title):
            calls.append(url)
            return {"director": "David Lynch", "note": "35mm"}

        ours = film("Eraserhead", "1977", "David Lynch")
        match(ours, {"title": "Rocky", "detail_url": "https://a"}, details)
        matched, _ = match(ours, {"title": "Eraserhead", "detail_url": "https://b"}, details)
        self.assertEqual(calls, ["https://b"])
        self.assertEqual(matched[0]["note"], "35mm")


class Parsing(unittest.TestCase):
    def test_clock(self):
        self.assertEqual(fs.parse_clock("12:05 am"), (0, 5))
        self.assertEqual(fs.parse_clock("12:00pm"), (12, 0))
        self.assertEqual(fs.parse_clock("11:59 pm"), (23, 59))

    def test_year_rolls_over(self):
        self.assertEqual(fs.infer_year(1, 3, datetime(2026, 12, 20)), 2027)
        self.assertEqual(fs.infer_year(12, 30, datetime(2027, 1, 2)), 2026)
        self.assertEqual(fs.infer_year(1, 9, datetime(2027, 1, 2)), 2027)

    def test_events(self):
        graph = {"@graph": [
            {"@type": "Movie", "@id": "#m", "name": "Beau Travail", "dateCreated": "2000-05-03",
             "director": [{"name": "Claire Denis"}]},
            {"@type": "ScreeningEvent", "name": "Beau Travail - 1/17/27 @ 7:00 pm",
             "startDate": "2027-01-17T19:00:00-08:00", "url": "https://v/purchase/1",
             "workPresented": {"@id": "#m"}},
            {"@type": "ScreeningEvent", "name": "Off", "startDate": "2027-01-18T19:00:00-08:00",
             "eventStatus": "https://schema.org/EventCancelled"},
        ]}
        page = f'<script type="application/ld+json">{json.dumps(graph)}</script>'
        [showing] = fs.parse_events(page)
        self.assertEqual((showing["title"], showing["director"], showing["year"]),
                         ("Beau Travail", "Claire Denis", 2000))

    def test_heights(self):
        page = """<h1><span>January 2027</span></h1>
            <div id="day9" class="calendar-cell"><div class="calendar-listing">
            <h3> <a href="/films-and-events/rocky"> Rocky </a> </h3><ul>
            <li> <a href="#">7:00pm</a> <span class="film-format">35mm</span> </li></ul></div></div>"""
        url = "https://heightstheater.com/calendar/january/2027"
        [showing] = fs.parse_heights(page, 2027, 1, fs.CENTRAL, url)
        self.assertEqual(showing["start"], "2027-01-09T19:00:00-06:00")
        self.assertEqual(showing["url"], "https://heightstheater.com/films-and-events/rocky")
        self.assertEqual(showing["note"], "35mm")
        # Another month's grid isn't read under this month's dates.
        self.assertEqual(fs.parse_heights(page, 2027, 2, fs.CENTRAL, url), [])

    def test_newbev(self):
        page = """<article class="event-card"> <a href="https://thenewbev.com/program/x/">
            <span class="event-card__month">January</span> <span class="event-card__numb">09</span>
            <time class="event-card__time">11:59 pm</time>
            <h4 class="event-card__title"> Eraserhead </h4></a> </article>"""
        [showing] = fs.parse_newbev(page, datetime(2027, 1, 2), fs.PACIFIC)
        self.assertEqual(showing["start"], "2027-01-09T23:59:00-08:00")


    def test_alamo(self):
        source = {"cinemas": {"1701": "alamo-dtla"}, "market": "los-angeles"}
        session = {"cinemaId": "1701", "presentationSlug": "w", "showTimeClt": "2027-01-04T19:00:00",
                   "cinemaTimeZoneName": "America/Los_Angeles", "formatSlug": "35mm"}
        data = {"presentations": [{"slug": "w", "show": {"title": "Werwulf"}}],
                "sessions": [session, {**session, "cinemaId": "9"}, {**session, "isHidden": True}]}
        [showing] = fs.parse_alamo(data, source)
        self.assertEqual((showing["start"], showing["venue"], showing["note"]),
                         ("2027-01-04T19:00:00-08:00", "alamo-dtla", "35mm"))

    def test_veezi(self):
        event = [{"@type": "VisualArtsEvent", "name": "Naked 35mm", "duration": "PT2H11M",
                  "startDate": "2027-01-02T14:00:00-08:00", "url": "https://v"}]
        page = f'<script type="application/ld+json">{json.dumps(event)}</script>'
        [showing] = fs.parse_veezi(page)
        self.assertEqual((showing["runtime"], showing["note"]), (131, "35mm"))

    def test_cinematheque(self):
        event = {"link": "https://a", "title": {"rendered": "HARAKIRI"}, "acf": {
            "event_details": {"release_year": "1962", "director": "Masaki Kobayashi"},
            "event_hero": {"dates": "SAT JAN 9, 2027", "times": "7:30 PM"},
            "location_section": {"locations": [{"location_title": "Aero Theatre"}]}}}
        [showing] = fs.parse_cinematheque([event], {"locations": {"Aero Theatre": "aero"}})
        self.assertEqual((showing["start"], showing["venue"], showing["year"]),
                         ("2027-01-09T19:30:00-08:00", "aero", 1962))

    def test_mspfilm(self):
        page = """Dir. Robert Eggers 120 min <p>Release Year: 2026</p>
            <p class="gecko-show-events__date">Saturday, January 2nd</p>
            <button class="gecko-show-events__showtime" data-x="1"> <span>12:30 pm</span> </button>
            <p class="gecko-show-events__date">Sunday, January 3rd</p>
            <button class="gecko-show-events__showtime" data-x="2"> <span>3:30 pm</span> </button>"""
        showings = fs.parse_mspfilm(page, "Werwulf", "https://m", datetime(2027, 1, 2))
        self.assertEqual([s["start"] for s in showings],
                         ["2027-01-02T12:30:00-06:00", "2027-01-03T15:30:00-06:00"])
        self.assertEqual((showings[0]["director"], showings[0]["year"]), ("Robert Eggers", 2026))


    def test_squarespace(self):
        source = {"calendar": "https://p.com/all-events", "category": "Movies", "zone": fs.CENTRAL}
        event = {"title": "Alien (1979) 35mm presentation", "categories": ["Movies"],
                 "startDate": 1799976600989, "fullUrl": "/all-events/alien-27"}
        data = {"upcoming": [event, {**event, "title": "SOLD OUT: Alien (1979)"},
                             {**event, "categories": ["Live Events"]}]}
        showing, sold_out = fs.parse_squarespace(data, source)
        self.assertEqual((showing["start"], showing["url"], showing["note"]),
                         ("2027-01-14T19:30:00-06:00", "https://p.com/all-events/alien-27", "35mm"))
        self.assertEqual((sold_out["title"], sold_out["note"]), ("Alien (1979)", "sold out"))
        self.assertEqual(len(match(film("Alien", "1979", "Ridley Scott"), showing)[0]), 1)

    def test_academy(self):
        event = {"@type": "ScreeningEvent", "name": "Kubo in Dolby Vision", "url": "https://a",
                 "startDate": "2027-01-02T11:00:00-08:00", "description": "See Kubo (2016, PG), ..."}
        page = f'<script type="application/ld+json">{json.dumps({"@graph": [event]})}</script>'
        [showing] = fs.parse_academy(page)
        self.assertEqual(showing["year"], 2016)
        self.assertEqual(len(match(film("Kubo", "2016", "Travis Knight"), showing)[0]), 1)
        self.assertEqual(match(film("Kubo", "1999", "Someone Else"), showing), ([], []))

    def test_cary(self):
        page = """<h1 class="mb-1"> Bitter Christmas </h1> <span>Saturday, January 02, 2027</span>
            <span> 4 pm </span> Rated R | 111 minutes | 2026 | Comedy"""
        [showing] = fs.parse_cary(page, "https://c")
        self.assertEqual((showing["start"], showing["runtime"], showing["year"]),
                         ("2027-01-02T16:00:00-05:00", 111, 2026))


    def test_landmark(self):
        films = [{"id": "1", "title": "Werwulf", "release": "2026-12-25T00:00:00.000Z",
                  "runtime": 7260, "direction": ["Robert Eggers"]}]
        slot = {"startsAt": "2027-01-02T13:15:00", "data": {"ticketing": [{"urls": ["https://t"]}]}}
        schedules = {"nuart": {"1": {"2027-01-02": [slot]}, "9": {"2027-01-02": [slot]}}}
        [showing] = fs.parse_landmark(schedules, films)
        self.assertEqual((showing["start"], showing["url"], showing["director"], showing["runtime"]),
                         ("2027-01-02T13:15:00-08:00", "https://t", "Robert Eggers", 121))

    def test_emagine(self):
        data = {
            "screen_attributes": {"607": {"shortname": "2D"}, "608": {"shortname": "35mm"}},
            "movies": {"5": {"title": "Get Carter {1971} 55th Anniversary &amp; 4K", "permalink": "https://e",
                             "runtime": "1 hr 52 mins", "opening_date": "2027-01-14", "content": ""}},
            "sessions_by_theatre": {"3680": {"business_dates": {"2027-01-14": {"5": {"groups": [
                {"sessions": [{"showtime": "2027-01-14 19:30", "session_attributes": [607, 608]}]}]}}}}},
        }
        [showing] = fs.parse_emagine(data, "emagine-willow-creek")
        self.assertEqual((showing["start"], showing["note"], showing["runtime"]),
                         ("2027-01-14T19:30:00-06:00", "35mm", 112))
        self.assertEqual(len(match(film("Get Carter", "1971", "Mike Hodges"), showing)[0]), 1)
        self.assertEqual(match(film("Get Carter", "2000", "Stephen Kay"), showing), ([], []))


class Manual(unittest.TestCase):
    def test_reads_good_entries_and_reports_bad_ones(self):
        good = {"imdbID": "tt0084787", "venue": "trylon", "start": "2027-07-05T19:00"}
        with tempfile.NamedTemporaryFile("w", suffix=".json") as f:
            json.dump({"screenings": [good, {**good, "venue": "nope"}, {**good, "start": "soon"}]}, f)
            f.flush()
            screenings, problems = fs.read_manual(f.name)
        self.assertEqual(screenings[0]["start"], "2027-07-05T19:00:00-05:00")
        self.assertEqual(len(screenings), 1)
        self.assertEqual(len(problems), 2)


if __name__ == "__main__":
    unittest.main()
