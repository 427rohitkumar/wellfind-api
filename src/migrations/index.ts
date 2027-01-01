import * as migration_20261121_073449_initial_schema from './20261121_073449_initial_schema';
import * as migration_20261122_131531_mobile_notifications from './20261122_131531_mobile_notifications';
import * as migration_20261122_195151_account_deletion from './20261122_195151_account_deletion';
import * as migration_20261124_112458_add_roles_to_users from './20261124_112458_add_roles_to_users';
import * as migration_20261128_063005_test_flow from './20261128_063005_test_flow';
import * as migration_20261128_191000_enquiry_intent from './20261128_191000_enquiry_intent';
import * as migration_20261129_004000_test_payment_link from './20261129_004000_test_payment_link';
import * as migration_20261129_091500_address_and_growth from './20261129_091500_address_and_growth';
import * as migration_20261129_154500_teacher_feedbacks from './20261129_154500_teacher_feedbacks';
import * as migration_20261201_083820 from './20261201_083820';
import * as migration_20261202_123000_tuition_joining_cycle from './20261202_123000_tuition_joining_cycle';
import * as migration_20261202_130500_tuition_payments from './20261202_130500_tuition_payments';
import * as migration_20261202_162000_reg_fee_recovery from './20261202_162000_reg_fee_recovery';
import * as migration_20261202_170000_test_mode_and_test_records from './20261202_170000_test_mode_and_test_records';
import * as migration_20261203_032000_question_papers_and_assessment_manager from './20261203_032000_question_papers_and_assessment_manager';
import * as migration_20261203_042500_online_test_link_and_papers from './20261203_042500_online_test_link_and_papers';
import * as migration_20261204_181500_teacher_doc_verification from './20261204_181500_teacher_doc_verification';
import * as migration_20261205_045000_content_manager_and_study_materials from './20261205_045000_content_manager_and_study_materials';
import * as migration_20261205_194500_question_paper_subject_topic from './20261205_194500_question_paper_subject_topic';
import * as migration_20261205_213000_test_categories_paper_teachers from './20261205_213000_test_categories_paper_teachers';
import * as migration_20261205_233000_teacher_papers_online_class_tests from './20261205_233000_teacher_papers_online_class_tests';
import * as migration_20261205_235500_syllabus_chapters_paper_library from './20261205_235500_syllabus_chapters_paper_library';
import * as migration_20261206_010000_study_material_content from './20261206_010000_study_material_content';
import * as migration_20261206_020000_study_article_fields from './20261206_020000_study_article_fields';
import * as migration_20261207_010000_study_books from './20261207_010000_study_books';
import * as migration_20261207_020000_study_book_thumbnail from './20261207_020000_study_book_thumbnail';
import * as migration_20261207_030000_study_courses from './20261207_030000_study_courses';
import * as migration_20261207_040000_skill_courses_and_enrollments from './20261207_040000_skill_courses_and_enrollments';
import * as migration_20261207_050000_course_categories_and_payment_links from './20261207_050000_course_categories_and_payment_links';
import * as migration_20261208_030000_study_material_sections from './20261208_030000_study_material_sections';
import * as migration_20261209_140000_course_enrollment_progress from './20261209_140000_course_enrollment_progress';
import * as migration_20261209_150000_skill_based_teachers from './20261209_150000_skill_based_teachers';
import * as migration_20261213_120000_course_certificates from './20261213_120000_course_certificates';
import * as migration_20261214_120000_course_reviews from './20261214_120000_course_reviews';
import * as migration_20261214_130000_course_enrollment_test_flag from './20261214_130000_course_enrollment_test_flag';
import * as migration_20261214_140000_course_reviews_locked_docs from './20261214_140000_course_reviews_locked_docs';
import * as migration_20261215_050000_student_learning_sessions from './20261215_050000_student_learning_sessions';
import * as migration_20261215_060000_teacher_profiles_optional_enquiry from './20261215_060000_teacher_profiles_optional_enquiry';
import * as migration_20261219_050000_self_serve_onboarding_and_map from './20261219_050000_self_serve_onboarding_and_map';
import * as migration_20261228_153000_demo_request_initiated_by from './20261228_153000_demo_request_initiated_by';
import * as migration_20261228_154000_demo_request_fee_confirm from './20261228_154000_demo_request_fee_confirm';
import * as migration_20261228_235500_smart_tracking_s1_s3 from './20261228_235500_smart_tracking_s1_s3';
import * as migration_20261229_005500_smart_tracking_entitlement from './20261229_005500_smart_tracking_entitlement';
import * as migration_20261229_015000_demo_days_trial from './20261229_015000_demo_days_trial';
import * as migration_20261229_170000_tracking_mode_and_proration from './20261229_170000_tracking_mode_and_proration';
import * as migration_20261229_172000_demo_dates_completed from './20261229_172000_demo_dates_completed';
import * as migration_20261230_183000_users_auth_columns_fix from './20261230_183000_users_auth_columns_fix';
import * as migration_20261230_185500_teacher_location_and_reviews from './20261230_185500_teacher_location_and_reviews';
import * as migration_20261230_192000_demo_requests_booking_cols from './20261230_192000_demo_requests_booking_cols';
import * as migration_20261231_021500_smart_tracking_voice_and_mutual_check from './20261231_021500_smart_tracking_voice_and_mutual_check';
import * as migration_20261231_042500_demo_requests_leaderboard_opt_in from './20261231_042500_demo_requests_leaderboard_opt_in';
import * as migration_20270101_185000_online_classes_phase1 from './20270101_185000_online_classes_phase1';

export const migrations = [
  {
    up: migration_20261121_073449_initial_schema.up,
    down: migration_20261121_073449_initial_schema.down,
    name: '20261121_073449_initial_schema',
  },
  {
    up: migration_20261122_131531_mobile_notifications.up,
    down: migration_20261122_131531_mobile_notifications.down,
    name: '20261122_131531_mobile_notifications',
  },
  {
    up: migration_20261122_195151_account_deletion.up,
    down: migration_20261122_195151_account_deletion.down,
    name: '20261122_195151_account_deletion',
  },
  {
    up: migration_20261124_112458_add_roles_to_users.up,
    down: migration_20261124_112458_add_roles_to_users.down,
    name: '20261124_112458_add_roles_to_users',
  },
  {
    up: migration_20261128_063005_test_flow.up,
    down: migration_20261128_063005_test_flow.down,
    name: '20261128_063005_test_flow',
  },
  {
    up: migration_20261128_191000_enquiry_intent.up,
    down: migration_20261128_191000_enquiry_intent.down,
    name: '20261128_191000_enquiry_intent',
  },
  {
    up: migration_20261129_004000_test_payment_link.up,
    down: migration_20261129_004000_test_payment_link.down,
    name: '20261129_004000_test_payment_link',
  },
  {
    up: migration_20261129_091500_address_and_growth.up,
    down: migration_20261129_091500_address_and_growth.down,
    name: '20261129_091500_address_and_growth',
  },
  {
    up: migration_20261129_154500_teacher_feedbacks.up,
    down: migration_20261129_154500_teacher_feedbacks.down,
    name: '20261129_154500_teacher_feedbacks',
  },
  {
    up: migration_20261201_083820.up,
    down: migration_20261201_083820.down,
    name: '20261201_083820'
  },
  {
    up: migration_20261202_123000_tuition_joining_cycle.up,
    down: migration_20261202_123000_tuition_joining_cycle.down,
    name: '20261202_123000_tuition_joining_cycle',
  },
  {
    up: migration_20261202_130500_tuition_payments.up,
    down: migration_20261202_130500_tuition_payments.down,
    name: '20261202_130500_tuition_payments',
  },
  {
    up: migration_20261202_162000_reg_fee_recovery.up,
    down: migration_20261202_162000_reg_fee_recovery.down,
    name: '20261202_162000_reg_fee_recovery',
  },
  {
    up: migration_20261202_170000_test_mode_and_test_records.up,
    down: migration_20261202_170000_test_mode_and_test_records.down,
    name: '20261202_170000_test_mode_and_test_records',
  },
  {
    up: migration_20261203_032000_question_papers_and_assessment_manager.up,
    down: migration_20261203_032000_question_papers_and_assessment_manager.down,
    name: '20261203_032000_question_papers_and_assessment_manager',
  },
  {
    up: migration_20261203_042500_online_test_link_and_papers.up,
    down: migration_20261203_042500_online_test_link_and_papers.down,
    name: '20261203_042500_online_test_link_and_papers',
  },
  {
    up: migration_20261204_181500_teacher_doc_verification.up,
    down: migration_20261204_181500_teacher_doc_verification.down,
    name: '20261204_181500_teacher_doc_verification',
  },
  {
    up: migration_20261205_045000_content_manager_and_study_materials.up,
    down: migration_20261205_045000_content_manager_and_study_materials.down,
    name: '20261205_045000_content_manager_and_study_materials',
  },
  {
    up: migration_20261205_194500_question_paper_subject_topic.up,
    down: migration_20261205_194500_question_paper_subject_topic.down,
    name: '20261205_194500_question_paper_subject_topic',
  },
  {
    up: migration_20261205_213000_test_categories_paper_teachers.up,
    down: migration_20261205_213000_test_categories_paper_teachers.down,
    name: '20261205_213000_test_categories_paper_teachers',
  },
  {
    up: migration_20261205_233000_teacher_papers_online_class_tests.up,
    down: migration_20261205_233000_teacher_papers_online_class_tests.down,
    name: '20261205_233000_teacher_papers_online_class_tests',
  },
  {
    up: migration_20261205_235500_syllabus_chapters_paper_library.up,
    down: migration_20261205_235500_syllabus_chapters_paper_library.down,
    name: '20261205_235500_syllabus_chapters_paper_library',
  },
  {
    up: migration_20261206_010000_study_material_content.up,
    down: migration_20261206_010000_study_material_content.down,
    name: '20261206_010000_study_material_content',
  },
  {
    up: migration_20261206_020000_study_article_fields.up,
    down: migration_20261206_020000_study_article_fields.down,
    name: '20261206_020000_study_article_fields',
  },
  {
    up: migration_20261207_010000_study_books.up,
    down: migration_20261207_010000_study_books.down,
    name: '20261207_010000_study_books',
  },
  {
    up: migration_20261207_020000_study_book_thumbnail.up,
    down: migration_20261207_020000_study_book_thumbnail.down,
    name: '20261207_020000_study_book_thumbnail',
  },
  {
    up: migration_20261207_030000_study_courses.up,
    down: migration_20261207_030000_study_courses.down,
    name: '20261207_030000_study_courses',
  },
  {
    up: migration_20261207_040000_skill_courses_and_enrollments.up,
    down: migration_20261207_040000_skill_courses_and_enrollments.down,
    name: '20261207_040000_skill_courses_and_enrollments',
  },
  {
    up: migration_20261207_050000_course_categories_and_payment_links.up,
    down: migration_20261207_050000_course_categories_and_payment_links.down,
    name: '20261207_050000_course_categories_and_payment_links',
  },
  {
    up: migration_20261208_030000_study_material_sections.up,
    down: migration_20261208_030000_study_material_sections.down,
    name: '20261208_030000_study_material_sections',
  },
  {
    up: migration_20261209_140000_course_enrollment_progress.up,
    down: migration_20261209_140000_course_enrollment_progress.down,
    name: '20261209_140000_course_enrollment_progress',
  },
  {
    up: migration_20261209_150000_skill_based_teachers.up,
    down: migration_20261209_150000_skill_based_teachers.down,
    name: '20261209_150000_skill_based_teachers',
  },
  {
    up: migration_20261213_120000_course_certificates.up,
    down: migration_20261213_120000_course_certificates.down,
    name: '20261213_120000_course_certificates',
  },
  {
    up: migration_20261214_120000_course_reviews.up,
    down: migration_20261214_120000_course_reviews.down,
    name: '20261214_120000_course_reviews',
  },
  {
    up: migration_20261214_130000_course_enrollment_test_flag.up,
    down: migration_20261214_130000_course_enrollment_test_flag.down,
    name: '20261214_130000_course_enrollment_test_flag',
  },
  {
    up: migration_20261214_140000_course_reviews_locked_docs.up,
    down: migration_20261214_140000_course_reviews_locked_docs.down,
    name: '20261214_140000_course_reviews_locked_docs',
  },
  {
    up: migration_20261215_050000_student_learning_sessions.up,
    down: migration_20261215_050000_student_learning_sessions.down,
    name: '20261215_050000_student_learning_sessions',
  },
  {
    up: migration_20261215_060000_teacher_profiles_optional_enquiry.up,
    down: migration_20261215_060000_teacher_profiles_optional_enquiry.down,
    name: '20261215_060000_teacher_profiles_optional_enquiry',
  },
  {
    up: migration_20261219_050000_self_serve_onboarding_and_map.up,
    down: migration_20261219_050000_self_serve_onboarding_and_map.down,
    name: '20261219_050000_self_serve_onboarding_and_map',
  },
  {
    up: migration_20261228_153000_demo_request_initiated_by.up,
    down: migration_20261228_153000_demo_request_initiated_by.down,
    name: '20261228_153000_demo_request_initiated_by',
  },
  {
    up: migration_20261228_154000_demo_request_fee_confirm.up,
    down: migration_20261228_154000_demo_request_fee_confirm.down,
    name: '20261228_154000_demo_request_fee_confirm',
  },
  {
    up: migration_20261228_235500_smart_tracking_s1_s3.up,
    down: migration_20261228_235500_smart_tracking_s1_s3.down,
    name: '20261228_235500_smart_tracking_s1_s3',
  },
  {
    up: migration_20261229_005500_smart_tracking_entitlement.up,
    down: migration_20261229_005500_smart_tracking_entitlement.down,
    name: '20261229_005500_smart_tracking_entitlement',
  },
  {
    up: migration_20261229_015000_demo_days_trial.up,
    down: migration_20261229_015000_demo_days_trial.down,
    name: '20261229_015000_demo_days_trial',
  },
  {
    up: migration_20261229_170000_tracking_mode_and_proration.up,
    down: migration_20261229_170000_tracking_mode_and_proration.down,
    name: '20261229_170000_tracking_mode_and_proration',
  },
  {
    up: migration_20261229_172000_demo_dates_completed.up,
    down: migration_20261229_172000_demo_dates_completed.down,
    name: '20261229_172000_demo_dates_completed',
  },
  {
    up: migration_20261230_183000_users_auth_columns_fix.up,
    down: migration_20261230_183000_users_auth_columns_fix.down,
    name: '20261230_183000_users_auth_columns_fix',
  },
  {
    up: migration_20261230_185500_teacher_location_and_reviews.up,
    down: migration_20261230_185500_teacher_location_and_reviews.down,
    name: '20261230_185500_teacher_location_and_reviews',
  },
  {
    up: migration_20261230_192000_demo_requests_booking_cols.up,
    down: migration_20261230_192000_demo_requests_booking_cols.down,
    name: '20261230_192000_demo_requests_booking_cols',
  },
  {
    up: migration_20261231_021500_smart_tracking_voice_and_mutual_check.up,
    down: migration_20261231_021500_smart_tracking_voice_and_mutual_check.down,
    name: '20261231_021500_smart_tracking_voice_and_mutual_check',
  },
  {
    up: migration_20261231_042500_demo_requests_leaderboard_opt_in.up,
    down: migration_20261231_042500_demo_requests_leaderboard_opt_in.down,
    name: '20261231_042500_demo_requests_leaderboard_opt_in',
  },
  {
    up: migration_20270101_185000_online_classes_phase1.up,
    down: migration_20270101_185000_online_classes_phase1.down,
    name: '20270101_185000_online_classes_phase1',
  },
];
