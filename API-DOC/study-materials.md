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
| `urlSlug` | Last part of the topic's web address. Empty = made from the title (`the-water-cycle`). `practice-questions` is reserved for the chapter's practice page (`400`). Manager only; the answer always holds the one in use |
| `metaTitle`, `metaDescription`, `focusKeyword`, `shareImage` | Search and sharing fields, manager only (ignored from teachers). `shareImage` is an upload URL |
| `webPath` (read only) | `/study-material/<board>/<class>/<subject>/chapter-<n>/<topic-slug>`, for example `/study-material/cbse/class-5/science/chapter-2/the-water-cycle`. `<n>` is the chapter's place in its book |
| `readingMinutes`, `contentUpdatedAt` (read only) | Reading time from the text (about 200 words a minute, at least 1); `contentUpdatedAt` changes only when the text or article parts change |

Two published notes of one board and class cannot share a web address: `409`. List filter `access=public|private` and the summary count `privateCount` are for editors.

### Books, chapters and topics (school material)

A **book** is board + class + subject (Class 1 to 10). Its **chapters** are the shared chapter list (the same names the question papers use); chapter order is `position` of the list (empty = by creation) and the chapter number is its place in that order. A **topic** is a study note of that chapter; `topicOrder` orders topics inside the chapter (a new topic goes last; read only here, change it with `books/order`). Each topic is its own page. The **practice page** of a chapter (`.../chapter-<n>/practice-questions`) is made from the practice questions of its public topics; it has no record of its own.

Rules: submit and publish need note text or a video. One published topic per board + class + subject + chapter + type + **title** (course: course + lesson + type); a second gives `409`. A topic's chapter number and web address follow its chapter when chapters are reordered or one is deleted.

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
| `GET /api/study-materials/books` | Books the person may see: `{ docs: [{ key, board, studentClass, subject, title, subjectSlug, chapterCount, topicCount, published, draft, pending, rejected, emptyChapters, progress, canManage }], allocatedClasses, canCreateAnyClass }`. Editors: every book (from chapters and topics). Teachers: books fitting the board, class and subject of their accepted or active students, counting published topics only |
| `GET /api/study-materials/books/detail?board=&studentClass=&subject=` | One book: `{ book, chapters: [{ id, number, title, path, topics: [list items + path], practice: [{ topicId, topicTitle, questions }] }], totals }`. Editors see all statuses; teachers published topics only (`404` when the book does not fit their students; `400` outside Class 1 to 10). Answers are included |
| `PATCH /api/study-materials/books/order` | Editors only. `{ board, studentClass, subject, chapterIds: [] }` reorders the chapters (send every chapter once); `{ chapterId, topicIds: [] }` reorders the topics of a chapter (every topic once). Anything else `400`; others `403` |
| `PATCH /api/study-materials/books/info` | Editors only. `{ board, studentClass, subject, thumbnail?, description? }` changes the cover picture (a `https://` link or a `/` path, from the `study-image` upload) and/or the description (400 letters at most); only the fields sent change, an empty value clears it. Bad value or nothing to change `400`; others `403` |
| `GET /api/study-materials/courses` | Editors only (teachers `403`). Course collections (Course Material, apart from school books): `docs[]` of `{ key, courseName, courseCategory, thumbnail, description, lessonCount, published, draft, pending, progress }` and `categories[]` |
| `POST /api/study-materials/courses` | Editors only. `{ courseCategory, courseName, description?, thumbnail? }` makes a collection; same name again `409`; no category or name `400`. `201` |
| `PATCH /api/study-materials/courses` | Editors only. `{ courseName, description?, thumbnail? }` changes the description (400 letters) and/or picture of a collection; only fields sent change, empty clears. `404` unknown course |
| `DELETE /api/study-materials/courses?courseName=` | Editors only. Removes an empty collection; one with lessons `409` |
| `GET /api/study-materials/courses/detail?courseName=` | Editors only. `{ course, lessons[], totals }`; lessons in order with `number`, status, `path` (website address when published and public) |
| `PATCH /api/study-materials/courses/order` | Editors only. `{ courseName, lessonIds: [] }` sets the lesson order (every lesson once, else `400`); each lesson's `chapterNumber` follows its place. A new course lesson goes to the end |

Each list item also carries `slug`, `mine`, `canEdit`, `canDelete`, `canApprove`, `canReject`, `canUnpublish`, `videoCount`.

## Public routes (no sign-in)

Only `published` and `public` material: school notes of Class 1 to 10 and all online course lessons. `private` notes are hidden here with `404` (and are absent from lists, the catalog and the sitemap). No author or reviewer names, no `attachmentUrl`. Students have no login yet; they will read private notes through the Phase 2 portal.

| Route | Data |
|---|---|
| `GET /api/public/study-materials/catalog` | `{ boards: [{ board, total, classes: [{ studentClass, total, subjects: [{ key, name, count }] }] }], courses: [{ courseName, courseCategory, lessons }], total }` |
| `GET /api/public/study-materials?track=&board=&studentClass=&subject=&courseName=&search=` | `{ docs }` ordered by chapter or lesson number, without `body` |
| `GET /api/public/study-materials/:id` | `{ doc, related, prev, next }`; `404` when not public |
| `GET /api/public/study-materials/book?board=cbse&studentClass=class-5&subject=science` | The menu of a book: `{ book: { title, board, studentClass, subject, subjectSlug, path, topicCount }, chapters: [{ number, title, path, topics: [{ id, title, summary, readingMinutes, path }], practice: { path, count } \| null }] }`. Public topics only; chapters without one are left out but keep their numbers. `404` when the book has none |
| `GET /api/public/study-materials/by-path?board=cbse&studentClass=class-5&subject=science&chapter=chapter-2&slug=the-water-cycle` | One page of a book from its address (every part is a slug). `{ kind: 'topic' \| 'practice' \| 'chapter', book, chapter, doc?, practice?: { items: [{ topicId, topicTitle, topicPath, questions }] }, prev, next }`. No `slug` = chapter overview; `slug=practice-questions` = the chapter's practice page; `prev` and `next` are `{ kind, title, chapterTitle, chapterNumber, path }` in reading order (each chapter's topics, then its practice page). School notes only; `404` when missing, private or outside Class 1 to 10 |

List items and notes also carry `path` (website address; course lessons keep `/study-material/read/<slug>`), `subjectSlug`, `readingMinutes`, `lastUpdated`. A note adds `intro`, `learnPoints`, `keyPoints`, `questions` (with answers), the search fields and `shareImage`. `prev` and `next` are the neighbouring page in reading order, or `null`. For a school topic `GET /:id` also returns `kind`, `book`, `chapter` (menu entry) and `related` (the subject's public topics); a course lesson keeps `related` of its course. Catalog subjects now include `slug`.

## Database

Migrations `20261206_010000_study_material_content` (after `20261205_045000_content_manager_and_study_materials`), `20261206_020000_study_article_fields` (article, access and search columns; existing notes become `public`) `20261207_010000_study_books` (`syllabus_chapters.position`, `study_materials.topic_order`) and `20261207_020000_study_book_thumbnail` (table `study_books`: cover picture and description of a book) and `20261207_030000_study_courses` (table `study_courses`: category, description and cover of a course collection) must be applied before this API serves traffic. Note: web addresses of notes published under the first article scheme (`.../chapter-1-name`) are replaced by `.../chapter-1/<title>` when each note is next saved.

**Book cover and description:** `thumbnail` (string or `null`) and `description` (string) are returned on each book in `GET /books`, in `book` of `GET /books/detail` and in `book` of the public book and by-path responses. `null` = the apps show a default cover.
