# NS-ERP app: test report (10 December 2026)

Tested version: **2.0.1 (build 8)**. All tests ran on a test copy of the server and a scratch database. Your real database was not used.

## Results

| What was tested | Result |
|---|---|
| Add, edit, delete and buttons on the list screens | 61 of 61 passed |
| Work passing from one login to another | 23 of 23 passed |
| Menu screens opened (Super Admin, Principal, Academic Admin, HOD, Faculty, Student) | 84 opened, no errors |
| Website change shows in the app, and app change shows in the website | Passed both ways |
| Unit tests and code check | Passed, no errors or warnings |

The app was driven by automated tests that tap its real screens on this computer. **It was not run on a physical phone.** The Exam Cell login was tested through the marks workflow (open submissions, review, publish).

## Workflows that passed

- Super Admin assigns an HOD; HOD assigns a class in-charge and a subject.
- Student leave: student applies, class in-charge approves, HOD approves, student sees it.
- Staff leave: teacher applies, HOD approves, Principal approves, teacher sees it.
- Attendance: teacher marks, HOD approves, student sees it.
- Internal marks: teacher submits, Exam Cell publishes, student sees them.
- Portfolio: student adds a project, class in-charge approves.
- Announcement from Super Admin reaches the student.
- Class promotion, then undo.

## Website and app together

- Made in the app, seen in the website: leave with both approvals, internal marks, project, announcement.
- Made in the website, seen in the app: leave request, circular, holiday.
- Answered in the app, seen in the website: class in-charge approval, holiday deleted.

Screens update when opened or pulled down to refresh. They do not change by themselves while you are looking at them.

## Bugs found and fixed

App:
1. HOD could not approve student leave at all. Added a "Student leave" tab under Approvals.
2. Students could not see internal exam marks. Added to the Marks screen.
3. Drop-downs that pick a record sent the name instead of the ID, so adding students, classes and subjects failed.
4. Planner dates were never saved.
5. Automatic backup setting was rejected by the server.
6. Adding an HOD or class in-charge account failed (staff code missing).
7. Faculty form offered a role list that did not include "faculty".
8. Academic Admin had delete and promotion options the website does not give.
9. Leaving a report while it loaded could crash the screen.
10. A summary box on the leave screen could overflow with long labels.

Server (affects the website too):

11. Student leave went to the HOD saved in the class timetable, not the department's current HOD.
12. Principal results page returned an error.
13. HOD could not read their own course plan.

**The server fixes take effect only after the backend is restarted.** Your server on port 3030 was not running at the end of testing, so they load when you next start it.

## Not tested

- Push notifications (turned off on the test server).
- The over-the-air update on a real phone.
- File and photo uploads, CSV import and export.
- Coordinator assignments and some less used row actions.
- Several screens built by hand rather than from the shared list design were opened, but not every button on them was pressed.

## In the website but not in the app yet

- Faculty leave with class alteration requests.
- Faculty raising an attendance correction (approving one is in the app).
- HOD management of department subjects, subject-class mapping, break timings and the department timetable.
- Audit report generation and schedules.
- Backup download, restore and settings beyond the automatic backup options.
- "Promote all" (only undo is in the app).

## Things to know

- One sign-in per account: signing in on the app signs that account out of the website, and the other way round. This is how the server is designed.
- Your computer's network address changed to **192.168.1.6**. Version 2.0.1 is built for that address. A phone still on 2.0.0 looks for the old address, so install 2.0.1 from the file instead of waiting for the update prompt.
- Website problems seen along the way, not changed: sharing study materials saves nothing; the Exam Cell's rejection reason is not saved; mentorship shows 2024-2025.
- Nothing was committed to git.

## 2.0.2+9 (10 Dec 2026): fully native, website removed from the app

All on the scratch database; the real database was not written to.

| Check | Result |
|---|---|
| Analyzer | no errors or warnings |
| Unit tests (CSV import, period times, substitute matching) | pass |
| Every menu screen, all logins | 117 open without errors |
| Add / edit / delete on shared screens | 61 / 61 |
| Work passing between logins | 23 / 23 |
| Website change shows in the app | 5 / 5 |
| New parity screens, buttons pressed (`test/features_test.dart`) | 47 / 47 |

Bugs found and fixed while testing: leave substitute list was always empty; break setup asked for times the website pre-fills; Delete was offered on timetables the server will not delete.

Not tested: password reset (the test server sends no mail), photo uploads from the camera, opening downloaded files, coaching hand-over (no coaching data), and nothing was run on a physical phone.

## 2.0.3+10 (10 Dec 2026): second website audit

Added: first-hour attendance (deadline notice, HOD permission, pending hours, HOD entry), exam-day
attendance, internal exam editor, curriculum mapping, hour time limits, nominal roll, IA results and
fees "coming soon" pages, backup settings/download, student guardians, parent details, AICTE/COE IDs,
self-appraisal download, report downloads, PDF export.

Verified on a scratch database: 128 menu screens open for every login, 61/61 add/edit/delete,
23/23 workflows, 5/5 website-app sync, 47/47 and 18/18 button checks, unit tests, analyzer clean.

Not tested: on a physical phone, saving and opening downloaded files (PDF, backup, Word), asking for
HOD permission after a deadline has passed, password-reset email, camera upload.
