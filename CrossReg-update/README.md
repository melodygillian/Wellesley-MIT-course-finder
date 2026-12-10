# CrossReg — Wellesley × MIT Course Matcher

CrossReg helps Wellesley students find MIT subjects that fit their current class schedule and the weekday Exchange Bus timetable.

## What it does

1. Students search the current Wellesley catalog by course code, title, or instructor and add sections to a weekly calendar.
2. Personal time blocks can reserve labs, practices, work, or any other busy period.
3. The matcher removes MIT subjects whose required meeting groups conflict with the complete calendar.
4. Results show compatible lecture, recitation, and lab options and a suggested Exchange Bus trip.
5. Students can add a compatible MIT course to the calendar and remove any Wellesley course, MIT course, or time block with one click.
6. Search, level, and minimum student-rating filters narrow the results. Each result shows its FireRoad course-evaluation rating, estimated weekly workload, formal prerequisites, any clearly worded recommended preparation, and 🍂 Fall / 🌸 Spring offering badges.
7. A short guide at the top explains the complete planning flow. The entire schedule is saved in the browser.
8. Semester tabs keep Spring 2027 as the default while preserving Fall 2026 schedules and course data for reference.
9. A **Shuttle Finder** button in the header opens the companion [Wellesley Shuttle Tracker](https://melodygillian.github.io/Wellesley-shuttle-tracker/) for the next bus from wherever you are.

The generated catalog contains the complete set of scheduled courses exposed by the two upstream sources. Wellesley sections without a published meeting time and MIT subjects marked TBA are omitted because compatibility cannot be determined.

## Automatic catalog updates

`scripts/update_semester_catalog.py` downloads Spring 2027 sections from the [Wellesley Course Browser](https://courses.wellesley.edu/) spreadsheet export. MIT meeting times come from the Registrar's official [Subject Listing & Schedule](https://student.mit.edu/catalog/index.cgi) for Spring 2027 (`scripts/mit_subject_listing.py` crawls every department page and refuses to run if a page lists a different term). FireRoad is only used to add student ratings and workload, because its meeting times lag behind for upcoming terms. Subjects marked TBA, cancelled, or "Not offered regularly; consult department" without a schedule are left out. The generated browser-ready file is checked into the repository so the static site stays fast and available. The prior Fall 2026 catalog remains available through its tab.

The GitHub Actions workflow refreshes Spring 2027 every weekday and can also be run manually from the Actions tab. The weekday trips in `data/shuttle.js` were last verified against the official [Exchange Bus schedule](https://www.wellesley.edu/about-us/offices-departments/transportation/shuttle-bus-schedule) on October 24, 2026.

## Run locally

Open `index.html`, or serve the folder with any static web server. No build step or package installation is required.
