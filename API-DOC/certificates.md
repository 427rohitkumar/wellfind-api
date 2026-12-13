# Course completion certificates

Privately issued Wellfind Academic certificates. A finished course only makes an enrollment **eligible**; a certificate exists after staff approve it. Not a government, UGC, NCVET, NSQF or Skill India certificate.

Code: `src/services/certificateService.ts`, `src/lib/certificatePdf.ts`, `src/collections/CourseCertificates.ts`, `src/globals/CertificateSettings.ts`. Responses use the standard `apiSuccess` / `apiError` envelope.

## Eligibility

Course has `certificateIncluded`, payment `paid`, enrollment not `cancelled`, 100% complete with `completedAt`, and quiz score at least `certificateMinQuizScore` when the course sets one (0 = none).

## Staff (`courses` module; write access for POST and PUT)

| Method and path | Body / query | Result |
|---|---|---|
| `GET /api/courses/certificates` | `q` (student, course, ID), `status=valid\|revoked`, `page` | `docs`, `totalDocs`, `totalPages`, `page` (50 per page) |
| `GET /api/courses/certificates/review` | | `docs`: every paid enrollment with `state` `pending_approval\|issued\|revoked\|rejected\|in_progress\|not_applicable`, `eligible`, `reasons` |
| `GET /api/courses/certificates/{id}` | record id | certificate with `history` |
| `GET /api/courses/certificates/{id}/pdf` | | PDF |
| `POST /api/courses/certificates/enrollments/{enrollmentId}/approve` | `{ studentName? }` | 201 issued; 200 `alreadyIssued`; 422 not eligible; 400 name or signatory missing |
| `POST /api/courses/certificates/enrollments/{enrollmentId}/reject` | `{ reason }` (5+ characters) | 409 if a valid certificate exists |
| `POST /api/courses/certificates/{id}/revoke` | `{ reason }` (5+ characters) | 409 if already revoked |
| `GET` / `PUT /api/courses/certificates/settings` | `{ signatoryName, signatoryDesignation }` | Required before the first approval |

## Student (signed in)

| Method and path | Result |
|---|---|
| `GET /api/student/certificates` | `certificates` (own) and `pending` (complete, waiting for approval) |
| `GET /api/student/certificates/{id}/pdf` | PDF; 404 if not the owner, 403 if revoked |

## Public (no login, `Cache-Control: no-store`)

`GET /api/public/certificates/verify/{certificateId}`: `authentic`, `status` (`VALID` or `REVOKED`), `certificateId`, `studentName`, `courseName`, `completionDate`, `issueDate`, `issuedBy`. 404 for an unknown or malformed ID. No email, phone, record ids or revocation reason.

## Rules

- ID: `WF-XXXX-XXXX-XXXX-XXXX`, random, no 0/O/1/I/L.
- One valid certificate per enrollment (unique `activeKey`); approving twice returns the same one. After a revoke, a new approval issues a new ID and the old one stays `REVOKED`.
- Name, course, dates and signatory are a snapshot: later edits do not change an issued certificate.
- The QR code and printed link are `<public website>/verify/{certificateId}`.
- PDF: A4 landscape, private Cloudinary folder `certificates` (local `course-certificates/` without Cloudinary); rebuilt from the snapshot if the file is missing. Latin letters only.
