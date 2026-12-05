# Tests API

Two separate kinds of test.

| Kind | What | Data | Who enters the result |
|---|---|---|---|
| Entry (capability) test | Before teaching starts: mental ability, creativity, academic level and other scores | `enquiry-tests` | The allocated teacher (physical). Online: the student answers, the teacher or staff finish the report |
| Academic test | Weekly, monthly or other test while teaching | `allocation-work` with `kind: "test"` | The teaching teacher |

The online test is described in "Online test" below.

## Entry tests: staff

Needs `tests` access. Service `services/enquiryTestService.ts`.

| Route | Use |
|---|---|
| `GET, POST /api/admin/enquiry-tests` | List; request `{ studentEnquiryId, mode }` |
| `GET, PATCH /api/admin/enquiry-tests/:id` | Payment, tester, schedule, venue, status |
| `POST /api/admin/enquiry-tests/:id/payment-link` | Generate public `/pay/test/:token` link + WhatsApp message & `wa.me` URL |
| `GET /api/admin/enquiry-tests/testers` | Active teacher accounts |
| `GET /api/admin/enquiry-tests/assign?class=` | Students who can be given a test: `{ docs: [{ studentEnquiryId, name, phoneNumber, studentClass, locality, venue, test }], fees }` |
| `GET/POST /api/admin/question-papers`, `PATCH /:id` | Paper fields include `subject` (60 chars) and `topic` (120 chars); `q` also searches them. `testCategory` is `growth_checkup` (default) or `academic`. Academic needs `subject`, one class UKG to Class 10, `testType` (weekly, monthly, unit, term, half_yearly, annual, practice, other) and `academicSession` (`2026-27`, default current); sections are `academic`. Growth Check-up clears those fields; its area follows from the sections. GET filters: `testCategory`, `testType`, `subject`, `academicSession`; docs carry `assignedTeachers` and `teachers: [{ id, name }]`. `status`: draft, pending_review, published, rejected, archived; staff can set only draft, published or archived (PATCH). Teacher drafts are hidden from staff; docs carry `owner: { id, name }`, `needsApproval`, `reviewNote`. Prompts and instructions are reduced to plain formatting tags. Academic papers also take `board` (CBSE, ICSE, Bihar Board) and `chapters` (chapter ids of that board, class and subject): publishing needs the board, and a chapter when a list exists (not for half_yearly / annual). A published academic paper by staff is in the library; publishing a question set already there is `409`. More filters: `board`, `library=requested|in`; docs carry `chapters: [{ id, name }]`, `libraryStatus`, `inLibrary` |
| `PUT /api/admin/question-papers/:id/review` | `{ action: 'approve' | 'reject', note }` for a `pending_review` paper; note required to reject. Needs `question_papers` write; the teacher gets a push |
| `GET/POST /api/admin/question-papers/chapters`, `PATCH/DELETE .../chapters/:id` | Chapter list. GET `?board=&studentClass=&subject=`; POST `{ board, studentClass, subject, names[] }` returns `{ docs, skipped }`; PATCH `{ name }`; DELETE is `409` while a paper uses the chapter. Writes need `question_papers` write |
| `PUT /api/admin/question-papers/:id/library` | Teacher paper: `{ action: 'share' | 'decline' | 'remove', note }`. share/decline need `libraryStatus: requested`, remove needs `shared`; note required except share; share is `409` for a question set already in the library |
| `GET /api/admin/question-papers/:id/similar` | `{ docs: [{ id, code, title, percent, exact }] }`: library papers of the class holding 60% or more of its questions |
| `GET /api/admin/question-papers/teachers` | Active accounts with the teacher role (including multi-role): `{ docs: [{ id, name, email }] }` |
| `PUT /api/admin/question-papers/:id/teachers` | `{ teacherIds }` replaces who can use the paper (published only). Needs `question_papers` write; new teachers get a push |
| `GET /api/teachers/me/papers` | Own papers (any status), published assigned ones, and library papers that suit a live (accepted or active) student: same class, matching subject (spellings such as Maths and Mathematics count) and board (an empty board on either side matches): `{ docs: [paper with sections and answer keys, board, chapters, status, mine, assigned, inLibrary, libraryStatus, libraryNote, fits: [allocationId], locked, needsApproval, reviewNote, records: [{ id, allocationId, testDate, status, marks, maxMarks, percentage, online: null | { testUrl, accessPin, studentPhone, window, whatsappUrl, submitted } }]], students: [{ allocationId, name, studentClass, subject, board, canRecord }] }` |
| `GET /api/teachers/me/syllabus-chapters?board=&studentClass=&subject=` | `{ docs: [{ id, name, board, studentClass, subject }] }` |
| `POST /api/teachers/me/student-board` | `{ allocationId, board }` sets the school board of an own accepted or active student (staff: `PATCH /api/students/:id` `board`) |
| `POST /api/teachers/me/papers/:id/library` | Offers an own published academic paper to the library (`libraryStatus: requested`). Needs board and chapter; `409` for a question set already there |
| `POST /api/teachers/me/papers`, `PATCH/DELETE /api/teachers/me/papers/:id` | Teacher's own paper, academic only (`growth_checkup` is `403`): paper fields with `board`, `chapters`, plus `submit`. The code is automatic. `submit: false` = draft; `submit: true` = `published`, or `pending_review` for `half_yearly` / `annual`. Any later save recomputes this and takes the paper out of the library. PATCH and DELETE answer 409 once a test or booking uses the paper |
| `GET /api/teachers/me/test-records/:workId`, `POST` same | Submitted online answers with the paper; POST `{ subjectiveMarks: { "s_q": n }, feedback }` for every written answer sets total marks and `graded` |
| `GET /api/teachers/me/test-history?allocationId=&subject=` | `{ docs: [{ id, allocationId, studentName, studentClass, subject, testType, title, paperCode, testDate, status, marks, maxMarks, percentage, online, onlineSubmitted }], students, subjects, summary: { tests, marked, average, bySubject, byType } }` |
| `POST /api/teachers/me/papers/:id/conduct` | `{ allocationIds, testDate? }` records a paper test (`allocation-work`, kind `test`, linked `questionPaper`) for own accepted or active students. `{ allocationIds, mode: 'online', scheduledAt }` (academic papers whose choice questions all have a correct answer; student needs a mobile) also gives each student a link and PIN. Returns `{ created, skipped }` (skipped = marks already pending). Typed marks are saved with the allocation work `PATCH`, which answers 409 for a submitted online test. A paper that is only in the library (not own, not assigned) goes only to students it suits (`409`, or `404` when it suits none) |
| `POST /api/admin/enquiry-tests/assign` | `{ questionPaper, mode, tester, scheduledAt, students: [{ studentEnquiryId, venue? }], schedulingNote?, waivePayment? }` (1-100 students, published Growth Check-up paper of the student's class; academic papers are refused). Returns `{ results: [{ studentEnquiryId, name, testId, outcome: scheduled\|awaiting_payment\|failed, message }], scheduled, awaitingPayment, failed }` |
| `POST /api/admin/enquiry-tests/:id/online-link` | Booked online test with a paper: `{ token, accessPin, testUrl, window, whatsappMessage, whatsappUrl }` |

For `mode: "physical"`: the tester must be an active teacher (`400` otherwise), and `report` or `status: "report_ready"` in a staff `PATCH` returns `409`.

## Entry tests: public Razorpay payment link

No auth required; token is a 32-char hex string on `enquiry-tests.payment.paymentToken`.

| Route | Use |
|---|---|
| `GET /api/public/test-payments/:token` | Safe summary (`mode`, `fee`, `paymentStatus`, student name/class; no phone number) |
| `POST /api/public/test-payments/:token/order` | Create Razorpay order and store `payment.razorpayOrderId` |
| `POST /api/public/test-payments/:token/verify` | Verify Checkout HMAC + capture/confirm with Razorpay and mark `payment.status = "paid"` |

Razorpay webhook (`POST /api/payments/razorpay/webhook`) also handles `payment.captured`, `order.paid`, and `payment.authorized` matching `enquiry-tests.payment.razorpayOrderId`.

## Entry tests: allocated teacher

Active `teacher` account. Only physical tests allocated to the caller with status `scheduled`, `conducted` or `report_ready`; anything else is `404`. No payment or fee fields. `student.phoneNumber` is `null` once the result is submitted.

| Route | Use |
|---|---|
| `GET /api/teachers/me/tests` | `{ docs: [...] }` |
| `GET /api/teachers/me/tests/:id` | One test |
| `PATCH /api/teachers/me/tests/:id` | `{ report?, submit? }` |

`report`: `iqScore`, `creativityScore`, `academicScore` (0-100), `extraScores: [{ label (max 60), score (0-100) }]` (max 10), `strengths`, `improvementAreas`, `recommendation`, `testerNotes` (max 2000), `hoursPerWeek` (0-40 or null). Only the fields sent are changed.

Saving makes the test `conducted`. `submit: true` needs the three main scores and `recommendation`, makes it `report_ready`, and locks it (`409` afterwards).

## Online test

Allocated teacher: `POST /api/teachers/me/tests/:id/online-link` (same response as the staff route), `POST /api/teachers/me/tests/:id/evaluate` `{ subjectiveMarks, report?, submit? }`.

Public, no login. Time window: `scheduledAt` to `scheduledAt` + paper `durationMinutes`.

| Route | Use |
|---|---|
| `POST /api/public/online-tests/:token/verify` `{ phone, pin }` | `{ test, window: { state: not_started\|open\|expired, startsAt, endsAt, serverNow, durationMinutes }, paper }`. `paper.sections` is empty unless the test is open and not submitted; answer keys are never sent |
| `POST /api/public/online-tests/:token/submit` `{ phone, pin, answers }` | Once only. `409` before the start, cancelled or already submitted; `410` more than 2 minutes after the end |

Wrong mobile or PIN: `403`; after 5 wrong tries the link answers `429` for 15 minutes.

The same `verify` and `submit` routes serve online class tests (token on `allocation-work`): same response shape, phone = the tuition student's mobile. Objective-only papers are graded on submit; otherwise the record is `submitted` until the teacher marks the written answers.

## Academic tests

Teacher: `GET, POST /api/teacher-allocations/:id/work`, `PATCH, DELETE .../work/:wid`. For tests send `kind: "test"`, `period: "weekly" | "monthly" | "other"` (reads as `other` when unset), `title`, `description` (chapters or topics), `dueDate` (test date), `maxMarks`; grade with `status: "graded"`, `marks`, `feedback`.

Staff (read only, `tests` access): `GET /api/admin/academic-tests?period=&status=&page=&limit=` returns paginated `docs` with `student`, `teacher`, `subject`, `period`, `testDate`, `status`, `marks`, `maxMarks`, `percentage`, `feedback`.

## Database

Migration `20261128_063005_test_flow` adds `allocation_work.period` and the entry-test other scores table.
