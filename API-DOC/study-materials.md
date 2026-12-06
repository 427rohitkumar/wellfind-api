# Study material API

School notes (board, class, subject, chapter) and online course lessons. Notes are web pages (HTML) with YouTube videos; no PDF or video files are stored. Logic: `src/services/studyMaterialService.ts`.

All answers use the standard envelope: `{ success, message, data }`, errors `{ success: false, message, errors? }`.

## Who can do what

| Role | Read | Write |
|---|---|---|
| `super_admin` | Everything | Everything |
| `content_manager` | Everything | School material of `contentClasses` (empty = all classes) and every online course; publish, reject, unpublish |
| `teacher` (profile `approved`) | Published material and own | Own school notes as `draft` or `pending_review`; edit or delete only own `draft` or `rejected` |
| Other staff, unapproved teachers | `403` | `403` |

Direct Payload REST/GraphQL access to the collection is `super_admin` only.

## Fields

| Field | Notes |
|---|---|
| `track` | `school` (default) or `course` |
| `title`, `contentType` | Required. Types: Chapter Notes, Worksheet, Formula Sheet, Revision Guide, Activity Pack, Video Lesson |
| `board`, `studentClass`, `subject` | School only. Boards: CBSE, ICSE, Bihar Board, Wellfind Kids |
| `chapterId` or `chapterTitle` | School: a chapter of the shared list, or a title that is matched to it. Publishing needs a listed chapter (boards CBSE, ICSE, Bihar Board; UKG to Class 10) |
| `courseCategory`, `courseName`, `chapterTitle` | Course only; `chapterTitle` is the lesson title |
| `chapterNumber` | Chapter or lesson number, orders the lists |
| `summary` | Short text; the website search description when `metaDescription` is empty |
| `body` | HTML, rebuilt from an allow list: headings, text styles, lists, checklists (`data-type="taskList"`/`taskItem`, `data-checked`), tables, quote, code, divider, links, images (`data-size` `small`/`medium`, `data-align` `center`/`right`), `mark` highlight, text colour on `span`, `text-align` on paragraphs and headings. No other attributes or styles survive. Old plain text is returned as paragraphs |
| `videos` | Send `[{ url, title }]` (YouTube links, up to 20); returned as `[{ videoId, title }]` |
| `attachmentUrl` | Kept for old pasted links; the CRM no longer sends it; never public |
| `status` / `action` | `draft`, `pending_review`, `published`, `rejected`. Actions: `draft`, `submit`, `publish` or `approve`, `reject` (needs `rejectionReason`) |

### Article fields (school notes)

| Field | Notes |
|---|---|
| `access` | `public` (default) or `private` (premium, for Wellfind students). Only `super_admin` and `content_manager` can set it; from a teacher it is ignored |
| `intro` | Opening paragraph, up to 2000 characters |
| `learnPoints`, `keyPoints` | "What you will learn" and "Key points": array of strings (a string is split on new lines), at most 12 each. Anything else gives `400` |
| `questions` | Practice questions, at most 60: `[{ type: "mcq" \| "short" \| "long", text, options, answer, hint }]`. `mcq` needs 2 to 6 non-empty `options`; the others keep `options: []`. `answer` and `hint` are optional. Shown as a plain list; nothing is ticked or scored. A wrong type or an empty question gives `400` |
| `urlSlug` | Last part of the web address. Empty = generated: `chapter-<number>-<chapter-name>` (other types add the type, for example `-worksheet`). Manager only; the answer always holds the one in use |
| `metaTitle`, `metaDescription`, `focusKeyword`, `shareImage` | Search and sharing fields, manager only (ignored from teachers). `shareImage` is an upload URL |
| `webPath` (read only) | `/study-material/<board>/<class>/<subject>/<slug>`, for example `/study-material/cbse/class-6/science/chapter-3-light` |
| `readingMinutes`, `contentUpdatedAt` (read only) | Reading time from the text (about 200 words a minute, at least 1); `contentUpdatedAt` changes only when the text or article parts change |

Two published notes of one board and class cannot share a web address: `409`. List filter `access=public|private` and the summary count `privateCount` are for editors.

Rules: submit and publish need note text or a video. One published note per board + class + subject + chapter + type (course: course + lesson + type); a second gives `409`.

## Signed-in routes

| Route | What |
|---|---|
| `GET /api/study-materials` | List without `body`. Query: `track`, `board`, `studentClass`, `subject`, `courseCategory`, `courseName`, `contentType`, `status`, `search`, `mine=true`, `forMyStudents=true` (teacher: published notes fitting the class, subject and board of accepted or active students), `page`, `limit` (max 200). Data: `docs`, `totalDocs`, `totalPages`, `page`, `statusCounts`, `allocatedClasses`, `canCreateAnyClass` (`studentCount` instead of `statusCounts` with `forMyStudents`) |
| `POST /api/study-materials` | Create, `201`, data `{ doc }` |
| `GET /api/study-materials/:id` | One note with `body` and `videos` |
| `PATCH /api/study-materials/:id` | Partial update and `action` |
| `DELETE /api/study-materials/:id` | Delete |
| `GET /api/study-materials/summary` | Dashboard counts (editors only) |
| `GET /api/study-materials/chapters?board=&studentClass=&subject=` | Shared chapter list |
| `POST /api/study-materials/chapters` | `{ board, studentClass, subject, names: [] }` |
| `PATCH, DELETE /api/study-materials/chapters/:id` | Rename (notes follow) or delete (`409` when a paper or note uses it) |
| `POST /api/uploads` with `purpose=study-image` | JPG, PNG or WebP up to 5 MB, public; returns `{ url }`. Stored on Cloudinary (`<CLOUDINARY_FOLDER>/study-materials`); without Cloudinary settings `503` in production, local media in development and tests. Editors and approved teachers |

Each list item also carries `slug`, `mine`, `canEdit`, `canDelete`, `canApprove`, `canReject`, `canUnpublish`, `videoCount`.

## Public routes (no sign-in)

Only `published` and `public` material: school notes of Class 1 to 10 and all online course lessons. `private` notes are hidden here with `404` (and are absent from lists, the catalog and the sitemap). No author or reviewer names, no `attachmentUrl`. Students have no login yet; they will read private notes through the Phase 2 portal.

| Route | Data |
|---|---|
| `GET /api/public/study-materials/catalog` | `{ boards: [{ board, total, classes: [{ studentClass, total, subjects: [{ key, name, count }] }] }], courses: [{ courseName, courseCategory, lessons }], total }` |
| `GET /api/public/study-materials?track=&board=&studentClass=&subject=&courseName=&search=` | `{ docs }` ordered by chapter or lesson number, without `body` |
| `GET /api/public/study-materials/:id` | `{ doc, related, prev, next }`; `404` when not public |
| `GET /api/public/study-materials/by-path?board=cbse&studentClass=class-6&subject=science&slug=chapter-3-light` | Same data from the website address (every part is a slug; `subject` is the `subjectSlug` of the list items). School notes only; `404` when missing or not public |

List items and notes also carry `path` (website address; course lessons keep `/study-material/read/<slug>`), `subjectSlug`, `readingMinutes`, `lastUpdated`. A note adds `intro`, `learnPoints`, `keyPoints`, `questions` (with answers), the search fields and `shareImage`. `prev` and `next` are `{ title, chapterTitle, chapterNumber, path }` of the neighbouring public chapter of the same subject and type, or `null`. Catalog subjects now include `slug`.

## Database

Migrations `20261206_010000_study_material_content` (after `20261205_045000_content_manager_and_study_materials`) and `20261206_020000_study_article_fields` (adds the article, access and search columns; existing notes become `public`) must be applied before this API serves traffic.
