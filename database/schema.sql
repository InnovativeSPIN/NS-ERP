-- MySQL dump 10.13  Distrib 9.7.1, for Win64 (x86_64)
--
-- Host: 127.0.0.1    Database: nscet_erp
-- ------------------------------------------------------
-- Server version	9.7.1

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Table structure for table `announcements`
--

DROP TABLE IF EXISTS `announcements`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `announcements` (
  `id` int NOT NULL AUTO_INCREMENT,
  `title` varchar(255) NOT NULL,
  `message` text NOT NULL,
  `type` varchar(50) DEFAULT 'general',
  `priority` varchar(20) DEFAULT 'normal',
  `targetRole` json NOT NULL,
  `department` varchar(50) DEFAULT NULL,
  `semester` varchar(20) DEFAULT NULL,
  `year` varchar(10) DEFAULT NULL,
  `term` varchar(10) DEFAULT NULL,
  `attachments` json DEFAULT NULL,
  `isActive` tinyint(1) DEFAULT '1',
  `createdById` int NOT NULL,
  `creatorRole` varchar(50) NOT NULL,
  `expiresAt` datetime DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  `creatorName` varchar(255) DEFAULT NULL,
  `creatorKey` varchar(40) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `createdById` (`createdById`)
) ENGINE=InnoDB AUTO_INCREMENT=43 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `attendance_correction_requests`
--

DROP TABLE IF EXISTS `attendance_correction_requests`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `attendance_correction_requests` (
  `id` int NOT NULL AUTO_INCREMENT,
  `department_id` int NOT NULL,
  `class_id` int NOT NULL,
  `subject_id` int NOT NULL,
  `faculty_id` int NOT NULL,
  `attendance_date` date NOT NULL,
  `period_slot_id` int NOT NULL,
  `reason` text NOT NULL,
  `proposed_changes` json NOT NULL,
  `status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `reviewed_by` int DEFAULT NULL,
  `reviewed_at` datetime DEFAULT NULL,
  `review_remarks` text,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `class_id` (`class_id`),
  KEY `subject_id` (`subject_id`),
  KEY `faculty_id` (`faculty_id`),
  CONSTRAINT `attendance_correction_requests_ibfk_1` FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `attendance_correction_requests_ibfk_2` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `attendance_correction_requests_ibfk_3` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `attendance_pending_hours`
--

DROP TABLE IF EXISTS `attendance_pending_hours`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `attendance_pending_hours` (
  `id` int NOT NULL AUTO_INCREMENT,
  `attendance_date` date NOT NULL,
  `class_id` int NOT NULL,
  `subject_id` int NOT NULL,
  `period_slot_id` int NOT NULL,
  `lab_group` varchar(20) NOT NULL DEFAULT '',
  `faculty_id` int NOT NULL,
  `hour` int NOT NULL,
  `resolved_at` datetime DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `pending_hour_once` (`attendance_date`,`class_id`,`period_slot_id`,`lab_group`)
) ENGINE=InnoDB AUTO_INCREMENT=192 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `audit_logs`
--

DROP TABLE IF EXISTS `audit_logs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `audit_logs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `timestamp` datetime DEFAULT NULL,
  `user_name` varchar(150) DEFAULT NULL,
  `role` varchar(50) DEFAULT NULL,
  `module` varchar(80) DEFAULT NULL,
  `action` varchar(150) DEFAULT NULL,
  `details` text,
  `ip_address` varchar(60) DEFAULT NULL,
  `severity` enum('Low','Medium','High','Critical') DEFAULT 'Low',
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=2290 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `auth_sessions`
--

DROP TABLE IF EXISTS `auth_sessions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `auth_sessions` (
  `principal` varchar(40) NOT NULL,
  `session_hash` char(64) NOT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`principal`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `backup_records`
--

DROP TABLE IF EXISTS `backup_records`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `backup_records` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(200) NOT NULL,
  `type` varchar(50) NOT NULL,
  `sizeMb` decimal(10,2) DEFAULT '0.00',
  `status` enum('Success','Failed') DEFAULT 'Success',
  `createdBy` varchar(150) DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=20 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `class_incharges`
--

DROP TABLE IF EXISTS `class_incharges`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `class_incharges` (
  `id` int NOT NULL AUTO_INCREMENT,
  `class_id` int NOT NULL,
  `faculty_id` int NOT NULL,
  `academic_year` varchar(20) NOT NULL,
  `assigned_by` int DEFAULT NULL COMMENT 'Department admin who assigned',
  `assigned_at` datetime DEFAULT NULL,
  `status` enum('active','inactive') DEFAULT 'active',
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_class_academic_year` (`class_id`,`academic_year`),
  KEY `assigned_by` (`assigned_by`),
  KEY `idx_faculty_id` (`faculty_id`),
  KEY `idx_class_id` (`class_id`),
  KEY `idx_status` (`status`),
  CONSTRAINT `class_incharges_ibfk_1` FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `class_incharges_ibfk_2` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=20 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `classes`
--

DROP TABLE IF EXISTS `classes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `classes` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `room` varchar(50) DEFAULT NULL,
  `department_id` int DEFAULT NULL,
  `capacity` int DEFAULT NULL,
  `status` enum('active','inactive') DEFAULT 'active',
  `batch` varchar(20) DEFAULT NULL,
  `semester` tinyint DEFAULT NULL,
  `academic_year` varchar(9) DEFAULT NULL,
  `section` varchar(10) DEFAULT NULL,
  `branch_department_id` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `department_id` (`department_id`),
  CONSTRAINT `classes_ibfk_1` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=111 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `coaching_hours`
--

DROP TABLE IF EXISTS `coaching_hours`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `coaching_hours` (
  `id` int NOT NULL AUTO_INCREMENT,
  `exam_id` int NOT NULL,
  `coaching_date` date NOT NULL,
  `class_id` int NOT NULL,
  `period_slot_id` int NOT NULL,
  `hour` int NOT NULL,
  `subject_id` int NOT NULL,
  `subject_faculty_id` int DEFAULT NULL,
  `faculty_id` int DEFAULT NULL,
  `note` varchar(255) DEFAULT NULL,
  `handover_reason` varchar(255) DEFAULT NULL,
  `cancelled` tinyint(1) NOT NULL DEFAULT '0',
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `coaching_once` (`coaching_date`,`class_id`,`period_slot_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `college_settings`
--

DROP TABLE IF EXISTS `college_settings`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `college_settings` (
  `name` varchar(40) NOT NULL,
  `value` text NOT NULL,
  `changedBy` varchar(150) DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `course_file_notifications`
--

DROP TABLE IF EXISTS `course_file_notifications`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `course_file_notifications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `course_file_id` int NOT NULL COMMENT 'FK -> course_files.id',
  `recipient_type` enum('faculty','department-admin') NOT NULL COMMENT 'Who should receive this notification',
  `recipient_id` int DEFAULT NULL COMMENT 'FK -> faculty_profiles.faculty_id',
  `notification_type` enum('submission_received','approval_request','approved','rejected','revision_requested') NOT NULL COMMENT 'Type of notification event',
  `title` varchar(255) NOT NULL COMMENT 'Notification title',
  `message` text COMMENT 'Notification message body',
  `is_read` tinyint(1) DEFAULT '0' COMMENT '1 = recipient has read this notification',
  `read_at` datetime DEFAULT NULL COMMENT 'When the recipient read the notification',
  `action_url` varchar(500) DEFAULT NULL COMMENT 'Link to relevant page (e.g., /approvals/123)',
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_recipient_read` (`recipient_id`,`is_read`),
  KEY `idx_course_file_id` (`course_file_id`),
  KEY `idx_created_at` (`created_at`),
  CONSTRAINT `course_file_notifications_ibfk_1` FOREIGN KEY (`course_file_id`) REFERENCES `course_files` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `course_file_notifications_ibfk_2` FOREIGN KEY (`recipient_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `course_files`
--

DROP TABLE IF EXISTS `course_files`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `course_files` (
  `id` int NOT NULL AUTO_INCREMENT,
  `faculty_id` int NOT NULL COMMENT 'FK -> faculty_profiles.faculty_id',
  `subject_id` int NOT NULL COMMENT 'FK -> subjects.id',
  `class_id` int NOT NULL COMMENT 'FK -> classes.id',
  `department_id` int NOT NULL COMMENT 'FK -> departments.id (for quick admin filtering)',
  `academic_year` varchar(20) NOT NULL COMMENT 'e.g., 2025-2026',
  `semester` int NOT NULL COMMENT 'Semester number (1-8)',
  `file_name` varchar(255) NOT NULL COMMENT 'Original uploaded filename',
  `file_path` varchar(500) NOT NULL COMMENT 'Server path to uploaded PDF file',
  `file_size` bigint DEFAULT NULL COMMENT 'File size in bytes',
  `file_hash` varchar(64) DEFAULT NULL COMMENT 'SHA256 hash for duplicate detection',
  `status` enum('draft','submitted','approved','rejected','revision_requested') DEFAULT 'draft' COMMENT 'Workflow status of the course file',
  `submission_date` datetime DEFAULT NULL COMMENT 'When faculty submitted for approval',
  `approval_remarks` text COMMENT 'Remarks from department admin on approval/rejection',
  `approved_by` int DEFAULT NULL COMMENT 'FK -> faculty_profiles.faculty_id (department admin who approved)',
  `approved_date` datetime DEFAULT NULL COMMENT 'When department admin approved',
  `is_active` tinyint(1) DEFAULT '0' COMMENT '1 = currently displayed to students, 0 = archived or draft',
  `version` int DEFAULT '1' COMMENT 'Version number for tracking updates',
  `notes` text COMMENT 'Internal notes (faculty can add details about the file)',
  `created_by` int NOT NULL COMMENT 'User ID who created/uploaded this file',
  `updated_by` int DEFAULT NULL COMMENT 'User ID who last modified',
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `subject_id` (`subject_id`),
  KEY `class_id` (`class_id`),
  KEY `approved_by` (`approved_by`),
  KEY `idx_course_file_assignment` (`faculty_id`,`subject_id`,`class_id`,`academic_year`,`semester`),
  KEY `idx_dept_status` (`department_id`,`status`),
  KEY `idx_status` (`status`),
  KEY `idx_submission_date` (`submission_date`),
  CONSTRAINT `course_files_ibfk_1` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE,
  CONSTRAINT `course_files_ibfk_2` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `course_files_ibfk_3` FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `course_files_ibfk_4` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `course_files_ibfk_5` FOREIGN KEY (`approved_by`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `course_lesson_plan_notifications`
--

DROP TABLE IF EXISTS `course_lesson_plan_notifications`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `course_lesson_plan_notifications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `course_lesson_plan_id` int NOT NULL COMMENT 'FK -> course_lesson_plans.id',
  `faculty_id` int NOT NULL COMMENT 'FK -> faculty_profiles.faculty_id',
  `subject_id` int DEFAULT NULL,
  `class_id` int DEFAULT NULL,
  `recipient_type` enum('faculty','department-admin') NOT NULL COMMENT 'Who should receive this notification',
  `recipient_id` int DEFAULT NULL COMMENT 'FK -> faculty_profiles.faculty_id',
  `notification_type` enum('approval_request','approved','rejected','revision_requested') NOT NULL COMMENT 'Type of notification event',
  `is_read` tinyint(1) DEFAULT '0',
  `created_at` datetime DEFAULT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `faculty_id` (`faculty_id`),
  KEY `idx_clpn_recipient_read` (`recipient_id`,`is_read`),
  KEY `idx_clpn_plan_id` (`course_lesson_plan_id`),
  CONSTRAINT `course_lesson_plan_notifications_ibfk_1` FOREIGN KEY (`course_lesson_plan_id`) REFERENCES `course_lesson_plans` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `course_lesson_plan_notifications_ibfk_2` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE,
  CONSTRAINT `course_lesson_plan_notifications_ibfk_3` FOREIGN KEY (`recipient_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=225 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `course_lesson_plans`
--

DROP TABLE IF EXISTS `course_lesson_plans`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `course_lesson_plans` (
  `id` int NOT NULL AUTO_INCREMENT,
  `faculty_id` int NOT NULL COMMENT 'FK -> faculty_profiles.faculty_id',
  `subject_id` int NOT NULL COMMENT 'FK -> subjects.id',
  `class_id` int NOT NULL COMMENT 'FK -> classes.id',
  `academic_year` varchar(20) NOT NULL COMMENT 'e.g., 2025-2026',
  `semester` int NOT NULL COMMENT 'Semester number (1-8)',
  `sno` tinyint NOT NULL COMMENT 'Sequential number within subject/class (1-based)',
  `unit_number` tinyint DEFAULT NULL COMMENT 'Unit number (1, 2, 3, etc.)',
  `unit_label` varchar(50) DEFAULT NULL COMMENT 'Unit label from PDF (e.g., "UNIT I", "UNIT II")',
  `topic` text NOT NULL COMMENT 'Full topic name from Course File Section X',
  `co_number` varchar(20) DEFAULT NULL COMMENT 'Course Outcome (e.g., CO1, CO2, C502.1)',
  `btl` varchar(100) DEFAULT NULL COMMENT 'Bloom TAX Level (BT1, BT2, BT3, etc. - comma-separated)',
  `delivery_mode` varchar(255) DEFAULT NULL COMMENT 'Content delivery method (PPT, E-Resources, BB, Case Study, etc.)',
  `reference_book` varchar(255) DEFAULT NULL COMMENT 'Reference book citation (e.g., T1-416, T2-03)',
  `periods_required` tinyint NOT NULL DEFAULT '1' COMMENT 'Number of class periods needed for this topic',
  `periods_taken` tinyint NOT NULL DEFAULT '0' COMMENT 'Number of periods already taught (incremented by period_topic_log)',
  `cumulative_periods` int DEFAULT NULL COMMENT 'Running total: SUM(periods_required) from start to this topic',
  `is_completed` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1 if periods_taken >= periods_required',
  `tentative_date` datetime DEFAULT NULL COMMENT 'Planned/target date to cover this topic',
  `approval_status` enum('pending','approved','rejected','revision_requested') DEFAULT 'pending' COMMENT 'Approval status by department admin (pending, approved, rejected, revision_requested)',
  `approval_remarks` text COMMENT 'Remarks from department admin on approval/rejection',
  `approved_by` int DEFAULT NULL COMMENT 'Department admin faculty_id who approved this plan',
  `approved_date` datetime DEFAULT NULL COMMENT 'When the department admin approved this plan',
  `created_by` int DEFAULT NULL COMMENT 'User ID who created this lesson plan entry',
  `updated_by` int DEFAULT NULL COMMENT 'User ID who last modified this entry',
  `upload_batch_id` varchar(50) DEFAULT NULL COMMENT 'Unique ID for batch upload (groups related topics)',
  `batch_submission_date` datetime DEFAULT NULL COMMENT 'When this batch was submitted for approval',
  `coverage_status` enum('completed','deviation') DEFAULT NULL COMMENT 'Status of topic coverage (completed or deviation)',
  `coverage_date` datetime DEFAULT NULL COMMENT 'Date when the topic coverage was recorded',
  `completed_date` datetime DEFAULT NULL COMMENT 'Date when the topic was marked as completed',
  `deviation_reason` text COMMENT 'Reason for deviation if status is deviation',
  `additional_notes` text COMMENT 'Additional notes about the topic coverage',
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_course_plan` (`faculty_id`,`subject_id`,`class_id`,`academic_year`,`semester`,`sno`),
  KEY `subject_id` (`subject_id`),
  KEY `idx_faculty_subject` (`faculty_id`,`subject_id`),
  KEY `idx_class_academic` (`class_id`,`academic_year`,`semester`),
  KEY `idx_completed` (`is_completed`),
  KEY `idx_pending` (`faculty_id`,`is_completed`),
  KEY `idx_batch_id` (`upload_batch_id`),
  KEY `idx_batch_submission` (`batch_submission_date`),
  CONSTRAINT `course_lesson_plans_ibfk_1` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE,
  CONSTRAINT `course_lesson_plans_ibfk_2` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `course_lesson_plans_ibfk_3` FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=11862 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `course_plan_documents`
--

DROP TABLE IF EXISTS `course_plan_documents`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `course_plan_documents` (
  `id` int NOT NULL AUTO_INCREMENT,
  `facultyId` int NOT NULL,
  `subjectId` int NOT NULL,
  `classId` int NOT NULL,
  `academicYear` varchar(20) NOT NULL,
  `semester` int NOT NULL,
  `planType` varchar(20) DEFAULT NULL,
  `details` json DEFAULT NULL,
  `progress` json DEFAULT NULL,
  `detailsCompletedAt` datetime DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_course_plan_document` (`facultyId`,`subjectId`,`classId`,`academicYear`,`semester`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `departments`
--

DROP TABLE IF EXISTS `departments`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `departments` (
  `id` int NOT NULL AUTO_INCREMENT,
  `short_name` varchar(50) NOT NULL,
  `full_name` varchar(255) NOT NULL,
  `parent_id` int DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=30 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `device_tokens`
--

DROP TABLE IF EXISTS `device_tokens`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `device_tokens` (
  `token_hash` char(64) NOT NULL,
  `token` text NOT NULL,
  `platform` varchar(20) NOT NULL DEFAULT 'android',
  `principal` varchar(40) NOT NULL,
  `session_hash` char(64) NOT NULL,
  `recipient_type` varchar(30) NOT NULL,
  `recipient_id` int NOT NULL,
  `department_id` int DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`token_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `disciplinary_records`
--

DROP TABLE IF EXISTS `disciplinary_records`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `disciplinary_records` (
  `id` int NOT NULL AUTO_INCREMENT,
  `studentId` int NOT NULL,
  `recordDate` date DEFAULT NULL,
  `type` enum('warning','suspension','fine','counseling') DEFAULT 'warning',
  `description` text NOT NULL,
  `actionTaken` text,
  `staffRemarks` text,
  `issuedByFacultyId` int DEFAULT NULL,
  `resolved` tinyint(1) DEFAULT '0',
  `resolvedDate` date DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `issuedByFacultyId` (`issuedByFacultyId`),
  CONSTRAINT `disciplinary_records_ibfk_1` FOREIGN KEY (`issuedByFacultyId`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=11 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `exam_cell_notifications`
--

DROP TABLE IF EXISTS `exam_cell_notifications`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `exam_cell_notifications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `submission_id` int DEFAULT NULL,
  `created_by` int DEFAULT NULL,
  `title` varchar(255) NOT NULL,
  `message` text NOT NULL,
  `type` enum('result_published','marks_submitted','marks_rejected','reminder','general') NOT NULL,
  `target_role` json NOT NULL,
  `department_id` int DEFAULT NULL,
  `class_id` int DEFAULT NULL,
  `semester` tinyint DEFAULT NULL,
  `academic_year` varchar(9) DEFAULT NULL,
  `is_sent` tinyint(1) DEFAULT '0',
  `sent_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `submission_id` (`submission_id`),
  KEY `created_by` (`created_by`),
  CONSTRAINT `exam_cell_notifications_ibfk_1` FOREIGN KEY (`submission_id`) REFERENCES `exam_cell_submissions` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `exam_cell_notifications_ibfk_2` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `exam_cell_submissions`
--

DROP TABLE IF EXISTS `exam_cell_submissions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `exam_cell_submissions` (
  `id` int NOT NULL AUTO_INCREMENT,
  `faculty_id` int DEFAULT NULL,
  `subject_id` int DEFAULT NULL,
  `class_id` int DEFAULT NULL,
  `semester` tinyint NOT NULL,
  `academic_year` varchar(9) NOT NULL,
  `batch` varchar(20) NOT NULL,
  `internal_number` int NOT NULL,
  `status` enum('submitted','under_review','published','rejected') NOT NULL DEFAULT 'submitted',
  `total_students` int DEFAULT '0',
  `submitted_at` datetime DEFAULT NULL,
  `reviewed_by` int DEFAULT NULL,
  `reviewed_at` datetime DEFAULT NULL,
  `published_by` int DEFAULT NULL,
  `published_at` datetime DEFAULT NULL,
  `rejection_reason` text,
  `notes` text,
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `faculty_id` (`faculty_id`),
  KEY `subject_id` (`subject_id`),
  KEY `class_id` (`class_id`),
  KEY `reviewed_by` (`reviewed_by`),
  CONSTRAINT `exam_cell_submissions_ibfk_1` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `exam_cell_submissions_ibfk_2` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `exam_cell_submissions_ibfk_3` FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `exam_cell_submissions_ibfk_4` FOREIGN KEY (`reviewed_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `faculty_events`
--

DROP TABLE IF EXISTS `faculty_events`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `faculty_events` (
  `event_id` int NOT NULL AUTO_INCREMENT,
  `faculty_id` int NOT NULL,
  `category` enum('Resource Person','FDP','Seminar','Workshop') NOT NULL,
  `organizer_type` enum('organized','participated') DEFAULT 'participated',
  `event_name` varchar(255) NOT NULL,
  `organizer` varchar(255) DEFAULT NULL,
  `event_date` datetime DEFAULT NULL,
  `document_url` text,
  `url` text,
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`event_id`),
  KEY `faculty_id` (`faculty_id`),
  CONSTRAINT `faculty_events_ibfk_1` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`)
) ENGINE=InnoDB AUTO_INCREMENT=106 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `faculty_experience`
--

DROP TABLE IF EXISTS `faculty_experience`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `faculty_experience` (
  `exp_id` int NOT NULL AUTO_INCREMENT,
  `faculty_id` int NOT NULL,
  `designation` varchar(100) DEFAULT NULL,
  `institution_name` varchar(255) DEFAULT NULL,
  `university` varchar(255) DEFAULT NULL,
  `department` varchar(150) DEFAULT NULL,
  `from_date` date DEFAULT NULL,
  `to_date` date DEFAULT NULL,
  `period` varchar(50) DEFAULT NULL,
  `is_current` tinyint(1) DEFAULT '0',
  PRIMARY KEY (`exp_id`),
  KEY `faculty_id` (`faculty_id`),
  CONSTRAINT `faculty_experience_ibfk_1` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=171 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `faculty_industry_experience`
--

DROP TABLE IF EXISTS `faculty_industry_experience`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `faculty_industry_experience` (
  `exp_id` int NOT NULL AUTO_INCREMENT,
  `faculty_id` int NOT NULL,
  `job_title` varchar(150) DEFAULT NULL,
  `company` varchar(255) DEFAULT NULL,
  `location` varchar(255) DEFAULT NULL,
  `from_date` date DEFAULT NULL,
  `to_date` date DEFAULT NULL,
  `period` varchar(50) DEFAULT NULL,
  `is_current` tinyint(1) DEFAULT '0',
  `status` enum('active','inactive') DEFAULT 'active',
  PRIMARY KEY (`exp_id`),
  KEY `faculty_id` (`faculty_id`),
  CONSTRAINT `faculty_industry_experience_ibfk_1` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=27 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `faculty_leave_schedules`
--

DROP TABLE IF EXISTS `faculty_leave_schedules`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `faculty_leave_schedules` (
  `id` int NOT NULL AUTO_INCREMENT,
  `faculty_id` int NOT NULL,
  `leave_id` int DEFAULT NULL,
  `from_date` datetime NOT NULL,
  `to_date` datetime NOT NULL,
  `is_active` tinyint(1) DEFAULT '1',
  `reason` text,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `faculty_id` (`faculty_id`),
  KEY `leave_id` (`leave_id`),
  CONSTRAINT `faculty_leave_schedules_ibfk_1` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE,
  CONSTRAINT `faculty_leave_schedules_ibfk_2` FOREIGN KEY (`leave_id`) REFERENCES `leaves` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=68 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `faculty_phd`
--

DROP TABLE IF EXISTS `faculty_phd`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `faculty_phd` (
  `phd_id` int NOT NULL AUTO_INCREMENT,
  `faculty_id` int NOT NULL,
  `status` varchar(100) DEFAULT NULL,
  `orcid_id` varchar(100) DEFAULT NULL,
  `thesis_title` text,
  `register_no` varchar(100) DEFAULT NULL,
  `guide_name` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`phd_id`),
  KEY `faculty_id` (`faculty_id`),
  CONSTRAINT `faculty_phd_ibfk_1` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=64 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `faculty_profiles`
--

DROP TABLE IF EXISTS `faculty_profiles`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `faculty_profiles` (
  `faculty_id` int NOT NULL AUTO_INCREMENT,
  `faculty_college_code` varchar(50) NOT NULL,
  `AICTE_ID` varchar(100) DEFAULT NULL,
  `Anna_University_ID` varchar(100) DEFAULT NULL,
  `Name` varchar(100) NOT NULL,
  `email` varchar(150) NOT NULL,
  `phone_number` varchar(20) DEFAULT NULL,
  `password` varchar(255) NOT NULL,
  `role_id` int DEFAULT NULL,
  `staff_type` enum('teaching','non_teaching') NOT NULL DEFAULT 'teaching',
  `department_id` int DEFAULT NULL,
  `designation` varchar(100) DEFAULT NULL,
  `educational_qualification` varchar(255) DEFAULT NULL,
  `phd_status` enum('Yes','No','Pursuing') DEFAULT 'No',
  `gender` enum('Male','Female','Other') DEFAULT NULL,
  `date_of_birth` datetime DEFAULT NULL,
  `date_of_joining` datetime DEFAULT NULL,
  `profile_image_url` longtext,
  `status` enum('active','on_leave','retired') DEFAULT 'active',
  `blood_group` varchar(10) DEFAULT NULL,
  `aadhar_number` varchar(20) DEFAULT NULL,
  `pan_number` varchar(20) DEFAULT NULL,
  `perm_address` text,
  `curr_address` text,
  `linkedin_url` text,
  `is_timetable_incharge` tinyint(1) DEFAULT '0' COMMENT 'Faculty is assigned as timetable incharge',
  `is_class_incharge` tinyint(1) DEFAULT '0' COMMENT 'Faculty is assigned as class incharge',
  `is_placement_coordinator` tinyint(1) DEFAULT '0' COMMENT 'Faculty is assigned as placement coordinator',
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  `departmentId` int GENERATED ALWAYS AS (`department_id`) VIRTUAL,
  PRIMARY KEY (`faculty_id`),
  UNIQUE KEY `email` (`email`),
  KEY `department_id` (`department_id`),
  CONSTRAINT `faculty_profiles_ibfk_1` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=633 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `faculty_research`
--

DROP TABLE IF EXISTS `faculty_research`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `faculty_research` (
  `research_id` int NOT NULL AUTO_INCREMENT,
  `faculty_id` int NOT NULL,
  `category` enum('Conference','Journal','Patent','Book Chapter') NOT NULL,
  `title` text NOT NULL,
  `author_names` text COMMENT 'Comma-separated author names',
  `abstract` text,
  `keywords` varchar(500) DEFAULT NULL,
  `publication_date` varchar(50) DEFAULT NULL,
  `publisher_organizer` varchar(255) DEFAULT NULL,
  `issn_isbn` varchar(50) DEFAULT NULL,
  `volume_issue` varchar(100) DEFAULT NULL,
  `pages` varchar(50) DEFAULT NULL,
  `type` enum('International','National') DEFAULT 'International',
  `status` enum('Published','Under Review','Accepted','Rejected') DEFAULT 'Published',
  `research_type` varchar(100) DEFAULT NULL COMMENT 'e.g., Original Research, Review, Case Study',
  `impact_factor` decimal(5,2) DEFAULT NULL,
  `citations` int DEFAULT '0',
  `indexed_in` varchar(200) DEFAULT NULL COMMENT 'e.g., SCI, SCOPUS, WoS',
  `url` text,
  `document_url` text,
  `ORCID_ID` varchar(50) DEFAULT NULL,
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`research_id`),
  KEY `faculty_id` (`faculty_id`),
  CONSTRAINT `faculty_research_ibfk_1` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`)
) ENGINE=InnoDB AUTO_INCREMENT=57 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `faculty_subject_assignments`
--

DROP TABLE IF EXISTS `faculty_subject_assignments`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `faculty_subject_assignments` (
  `id` int NOT NULL AUTO_INCREMENT,
  `faculty_id` int NOT NULL,
  `class_id` int DEFAULT NULL,
  `subject_id` int NOT NULL,
  `academic_year` varchar(20) NOT NULL,
  `semester` int DEFAULT NULL,
  `assigned_by` int DEFAULT NULL COMMENT 'Department admin who assigned',
  `assigned_at` datetime DEFAULT NULL,
  `status` enum('active','inactive') DEFAULT 'active',
  `total_hours` int DEFAULT '0' COMMENT 'Total hours for the subject',
  `batch` varchar(20) DEFAULT NULL COMMENT 'Batch year (e.g. 2025)',
  `no_of_periods` int DEFAULT '0' COMMENT 'Number of periods per week',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_fac_sub_class_year` (`faculty_id`,`subject_id`,`class_id`,`academic_year`),
  KEY `class_id` (`class_id`),
  KEY `assigned_by` (`assigned_by`),
  KEY `faculty_subject_assignments_faculty_id_academic_year` (`faculty_id`,`academic_year`),
  KEY `faculty_subject_assignments_subject_id_academic_year` (`subject_id`,`academic_year`),
  KEY `faculty_subject_assignments_status` (`status`),
  CONSTRAINT `faculty_subject_assignments_ibfk_1` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `faculty_subject_assignments_ibfk_2` FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `faculty_subject_assignments_ibfk_3` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=389 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `faculty_substitutes`
--

DROP TABLE IF EXISTS `faculty_substitutes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `faculty_substitutes` (
  `id` int NOT NULL AUTO_INCREMENT,
  `faculty_id` int NOT NULL COMMENT 'Absent faculty - FK -> faculty_profiles.faculty_id',
  `substitute_faculty_id` int NOT NULL COMMENT 'Requested substitute - FK -> faculty_profiles.faculty_id',
  `start_date` datetime NOT NULL COMMENT 'Leave start date',
  `end_date` datetime NOT NULL COMMENT 'Leave end date',
  `reason` text COMMENT 'Leave reason',
  `leave_id` int DEFAULT NULL COMMENT 'FK -> leave_requests.id',
  `status` enum('pending','approved','rejected') DEFAULT 'pending' COMMENT 'pending = waiting for substitute to accept; approved = substitute accepted; rejected = substitute rejected',
  `approved_by` int DEFAULT NULL COMMENT 'Self-approval by substitute_faculty_id on acceptance',
  `approval_date` datetime DEFAULT NULL COMMENT 'Date of approval/rejection',
  `requested_by` int NOT NULL COMMENT 'Same as faculty_id (the one requesting)',
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `faculty_id` (`faculty_id`),
  KEY `substitute_faculty_id` (`substitute_faculty_id`),
  KEY `leave_id` (`leave_id`),
  KEY `requested_by` (`requested_by`),
  CONSTRAINT `faculty_substitutes_ibfk_1` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE,
  CONSTRAINT `faculty_substitutes_ibfk_2` FOREIGN KEY (`substitute_faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE,
  CONSTRAINT `faculty_substitutes_ibfk_3` FOREIGN KEY (`leave_id`) REFERENCES `leaves` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `faculty_substitutes_ibfk_4` FOREIGN KEY (`requested_by`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `faculy_edu_qualification`
--

DROP TABLE IF EXISTS `faculy_edu_qualification`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `faculy_edu_qualification` (
  `membership_id` int NOT NULL AUTO_INCREMENT,
  `faculty_id` int NOT NULL,
  `degree` varchar(100) NOT NULL,
  `branch` varchar(150) NOT NULL,
  `college` varchar(255) DEFAULT NULL,
  `university` varchar(255) NOT NULL,
  `year` varchar(50) DEFAULT NULL,
  `percentage` varchar(20) DEFAULT NULL,
  `society_name` varchar(255) NOT NULL DEFAULT '',
  `status` enum('Active','Inactive') DEFAULT 'Active',
  PRIMARY KEY (`membership_id`),
  KEY `faculty_id` (`faculty_id`),
  CONSTRAINT `faculy_edu_qualification_ibfk_1` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=281 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `first_hour_permissions`
--

DROP TABLE IF EXISTS `first_hour_permissions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `first_hour_permissions` (
  `id` int NOT NULL AUTO_INCREMENT,
  `attendance_date` date NOT NULL,
  `class_id` int NOT NULL,
  `subject_id` int NOT NULL,
  `period_slot_id` int NOT NULL,
  `faculty_id` int NOT NULL,
  `reason` varchar(255) NOT NULL,
  `status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `decided_by` int DEFAULT NULL,
  `decided_at` datetime DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `first_hour_once` (`attendance_date`,`class_id`,`subject_id`,`period_slot_id`,`faculty_id`)
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `holidays`
--

DROP TABLE IF EXISTS `holidays`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `holidays` (
  `date` date NOT NULL,
  `name` varchar(150) NOT NULL,
  `addedBy` varchar(150) DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `hour_alterations`
--

DROP TABLE IF EXISTS `hour_alterations`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `hour_alterations` (
  `id` int NOT NULL AUTO_INCREMENT,
  `department_id` int NOT NULL,
  `class_id` int NOT NULL,
  `master_id` int NOT NULL,
  `subject_id` int NOT NULL,
  `period_slot_id` int NOT NULL,
  `alteration_date` date NOT NULL,
  `requesting_faculty_id` int NOT NULL,
  `substitute_faculty_id` int NOT NULL,
  `substitute_subject_id` int DEFAULT NULL,
  `reason` text NOT NULL,
  `substitute_status` enum('pending','accepted','rejected') NOT NULL DEFAULT 'pending',
  `hod_status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `reviewed_by` int DEFAULT NULL,
  `reviewed_at` datetime DEFAULT NULL,
  `review_remarks` text,
  `overlay_id` int DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `class_id` (`class_id`),
  KEY `subject_id` (`subject_id`),
  KEY `period_slot_id` (`period_slot_id`),
  KEY `requesting_faculty_id` (`requesting_faculty_id`),
  KEY `substitute_faculty_id` (`substitute_faculty_id`),
  CONSTRAINT `hour_alterations_ibfk_1` FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `hour_alterations_ibfk_2` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `hour_alterations_ibfk_3` FOREIGN KEY (`period_slot_id`) REFERENCES `period_slots` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `hour_alterations_ibfk_4` FOREIGN KEY (`requesting_faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE,
  CONSTRAINT `hour_alterations_ibfk_5` FOREIGN KEY (`substitute_faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=12 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `internal_exam_cycles`
--

DROP TABLE IF EXISTS `internal_exam_cycles`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `internal_exam_cycles` (
  `id` int NOT NULL AUTO_INCREMENT,
  `department_id` int NOT NULL,
  `semester` int NOT NULL,
  `number` int NOT NULL,
  `from_date` date NOT NULL,
  `to_date` date NOT NULL,
  `created_by` int DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `internal_exams`
--

DROP TABLE IF EXISTS `internal_exams`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `internal_exams` (
  `id` int NOT NULL AUTO_INCREMENT,
  `cycle_id` int NOT NULL,
  `exam_date` date NOT NULL,
  `subject_id` int NOT NULL,
  `ends_after_hour` int NOT NULL DEFAULT '3',
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `one_exam_a_day` (`cycle_id`,`exam_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `invigilation_duties`
--

DROP TABLE IF EXISTS `invigilation_duties`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `invigilation_duties` (
  `id` int NOT NULL AUTO_INCREMENT,
  `facultyId` int NOT NULL,
  `date` date NOT NULL,
  `time` varchar(50) NOT NULL,
  `hall` varchar(100) NOT NULL,
  `exam` varchar(200) NOT NULL,
  `department` varchar(50) DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=40 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `labs`
--

DROP TABLE IF EXISTS `labs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `labs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `lab_name` varchar(255) NOT NULL,
  `lab_code` varchar(50) NOT NULL,
  `department_id` int NOT NULL,
  `room_id` int DEFAULT NULL,
  `subject_ids` json DEFAULT NULL COMMENT 'Array of subject IDs that use this lab',
  `max_batch_size` int DEFAULT '30',
  `equipment_details` text,
  `software_installed` text,
  `lab_incharge_id` int DEFAULT NULL COMMENT 'Faculty ID who is in charge of this lab',
  `is_active` tinyint(1) DEFAULT '1',
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `lab_code` (`lab_code`),
  KEY `department_id` (`department_id`),
  KEY `room_id` (`room_id`),
  KEY `lab_incharge_id` (`lab_incharge_id`),
  CONSTRAINT `labs_ibfk_1` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `labs_ibfk_2` FOREIGN KEY (`room_id`) REFERENCES `rooms` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `labs_ibfk_3` FOREIGN KEY (`lab_incharge_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=7 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `leave_balance_v2`
--

DROP TABLE IF EXISTS `leave_balance_v2`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `leave_balance_v2` (
  `id` int NOT NULL AUTO_INCREMENT,
  `applicant_id` int NOT NULL,
  `applicant_type` varchar(20) NOT NULL,
  `academic_year` varchar(9) NOT NULL,
  `leave_type_id` int NOT NULL,
  `total_allocated` decimal(5,1) DEFAULT '0.0',
  `total_used` decimal(5,1) DEFAULT '0.0',
  `total_pending` decimal(5,1) DEFAULT '0.0',
  `total_remaining` decimal(5,1) DEFAULT '0.0',
  `updated_at` datetime DEFAULT NULL,
  `faculty_id` int GENERATED ALWAYS AS (if((`applicant_type` = _utf8mb4'faculty'),`applicant_id`,NULL)) VIRTUAL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `leave_notifications_v2`
--

DROP TABLE IF EXISTS `leave_notifications_v2`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `leave_notifications_v2` (
  `id` int NOT NULL AUTO_INCREMENT,
  `leave_request_id` int DEFAULT '0',
  `recipient_type` enum('faculty','department-admin','executiveadmin') NOT NULL,
  `recipient_id` int DEFAULT NULL,
  `notification_type` varchar(50) NOT NULL,
  `title` varchar(200) NOT NULL,
  `message` text,
  `is_read` tinyint(1) DEFAULT '0',
  `sent_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `leave_types`
--

DROP TABLE IF EXISTS `leave_types`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `leave_types` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(60) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB AUTO_INCREMENT=9 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `leaves`
--

DROP TABLE IF EXISTS `leaves`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `leaves` (
  `id` int NOT NULL AUTO_INCREMENT,
  `applicantId` int NOT NULL,
  `departmentId` int DEFAULT NULL,
  `leaveType` enum('Medical','Casual','Earned','On-Duty','Personal','Maternity','Comp-Off') NOT NULL,
  `startDate` datetime NOT NULL,
  `endDate` datetime NOT NULL,
  `totalDays` decimal(4,1) NOT NULL,
  `reason` text NOT NULL,
  `status` enum('pending','hod_approved','approved','rejected','cancelled') DEFAULT 'pending',
  `approvedById` int DEFAULT NULL,
  `approvalDate` datetime DEFAULT NULL,
  `approvalRemarks` text,
  `applicantType` enum('faculty','student') NOT NULL DEFAULT 'faculty',
  `affected_periods` json DEFAULT NULL COMMENT 'Array of timetable period IDs affected by this leave',
  `substitute_faculty_code` varchar(50) DEFAULT NULL COMMENT 'Faculty college code of the substitute',
  `substitute_status` enum('pending','accepted','rejected') DEFAULT NULL,
  `substitute_notified_at` datetime DEFAULT NULL,
  `substitute_response_at` datetime DEFAULT NULL,
  `substitute_remarks` text,
  `admin_approval_status` enum('pending','approved','rejected') DEFAULT NULL,
  `admin_approval_date` datetime DEFAULT NULL,
  `timetable_altered` tinyint(1) DEFAULT '0',
  `reassign_faculty_id` int DEFAULT NULL COMMENT 'Faculty ID who will cover during this leave',
  `documentUrl` varchar(255) DEFAULT NULL COMMENT 'URL of the uploaded supporting document',
  `loadAssign` text COMMENT 'Workload distribution details',
  `overall_status` enum('pending','substitute_pending','substitute_approved','substitute_rejected','hod_approved','timetable_pending','timetable_approved','executive_pending','executive_approved','approved','rejected','cancelled') DEFAULT 'pending' COMMENT 'Overall status of leave request through the complete workflow',
  `substitute_faculty_id` int DEFAULT NULL COMMENT 'Requested substitute faculty ID',
  `substitute_approval_status` enum('pending','approved','rejected') DEFAULT 'pending' COMMENT 'Substitute faculty approval decision',
  `substitute_approval_date` datetime DEFAULT NULL COMMENT 'Date when substitute approved or rejected',
  `substitute_rejection_reason` text COMMENT 'Reason provided by substitute if rejected',
  `timetable_incharge_approval_status` enum('pending','approved','rejected') DEFAULT 'pending' COMMENT 'Timetable incharge approval decision',
  `timetable_incharge_id` int DEFAULT NULL COMMENT 'Timetable incharge faculty ID',
  `timetable_incharge_approval_date` datetime DEFAULT NULL COMMENT 'Date when timetable incharge approved or rejected',
  `timetable_incharge_rejection_reason` text COMMENT 'Reason provided by timetable incharge if rejected',
  `executive_admin_approval_status` enum('pending','approved','rejected') DEFAULT NULL COMMENT 'Executive admin approval (only for leaves > 2 days)',
  `executive_admin_id` int DEFAULT NULL COMMENT 'Executive admin faculty ID who approved/rejected',
  `executive_admin_approval_date` datetime DEFAULT NULL COMMENT 'Date when executive admin approved or rejected',
  `executive_admin_rejection_reason` text COMMENT 'Reason provided by executive admin if rejected',
  `dept_admin_notified` tinyint(1) DEFAULT '0' COMMENT 'Whether department admin has been notified of alteration',
  `dept_admin_notified_at` datetime DEFAULT NULL COMMENT 'Timestamp when department admin was notified',
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `applicantId` (`applicantId`),
  KEY `departmentId` (`departmentId`),
  KEY `reassign_faculty_id` (`reassign_faculty_id`),
  KEY `substitute_faculty_id` (`substitute_faculty_id`),
  KEY `timetable_incharge_id` (`timetable_incharge_id`),
  KEY `executive_admin_id` (`executive_admin_id`),
  CONSTRAINT `leaves_ibfk_1` FOREIGN KEY (`applicantId`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE,
  CONSTRAINT `leaves_ibfk_2` FOREIGN KEY (`departmentId`) REFERENCES `departments` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `leaves_ibfk_3` FOREIGN KEY (`reassign_faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `leaves_ibfk_4` FOREIGN KEY (`substitute_faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `leaves_ibfk_5` FOREIGN KEY (`timetable_incharge_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `leaves_ibfk_6` FOREIGN KEY (`executive_admin_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=21 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!50003 SET @saved_cs_client      = @@character_set_client */ ;
/*!50003 SET @saved_cs_results     = @@character_set_results */ ;
/*!50003 SET @saved_col_connection = @@collation_connection */ ;
/*!50003 SET character_set_client  = utf8mb4 */ ;
/*!50003 SET character_set_results = utf8mb4 */ ;
/*!50003 SET collation_connection  = utf8mb4_unicode_ci */ ;
/*!50003 SET @saved_sql_mode       = @@sql_mode */ ;
/*!50003 SET sql_mode              = 'IGNORE_SPACE,ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION' */ ;
DELIMITER ;;
/*!50003 CREATE*/ /*!50017 */ /*!50003 TRIGGER `leave_balance_sync` AFTER UPDATE ON `leaves` FOR EACH ROW BEGIN
  IF NEW.applicantType = 'faculty' AND (NEW.status = 'approved') <> (OLD.status = 'approved')
     AND EXISTS (SELECT 1 FROM faculty_profiles WHERE faculty_id = NEW.applicantId) THEN
    IF NOT EXISTS (SELECT 1 FROM staff_leave_balance WHERE staff_id = NEW.applicantId AND leave_type = NEW.leaveType) THEN
      INSERT INTO staff_leave_balance (staff_id, leave_type, total_allowed, used_leaves, remaining_leaves)
      SELECT NEW.applicantId, NEW.leaveType, a.days, 0, a.days FROM (SELECT CASE NEW.leaveType
        WHEN 'Medical' THEN 10 WHEN 'Casual' THEN 12 WHEN 'Earned' THEN 15 WHEN 'On-Duty' THEN 10 WHEN 'Personal' THEN 5 ELSE 0 END AS days) a;
    END IF;
    UPDATE staff_leave_balance
    SET used_leaves = GREATEST(0, used_leaves + IF(NEW.status = 'approved', NEW.totalDays, -OLD.totalDays)),
        remaining_leaves = GREATEST(0, total_allowed - used_leaves)
    WHERE staff_id = NEW.applicantId AND leave_type = NEW.leaveType;
  END IF;
END */;;
DELIMITER ;
/*!50003 SET sql_mode              = @saved_sql_mode */ ;
/*!50003 SET character_set_client  = @saved_cs_client */ ;
/*!50003 SET character_set_results = @saved_cs_results */ ;
/*!50003 SET collation_connection  = @saved_col_connection */ ;
/*!50003 SET @saved_cs_client      = @@character_set_client */ ;
/*!50003 SET @saved_cs_results     = @@character_set_results */ ;
/*!50003 SET @saved_col_connection = @@collation_connection */ ;
/*!50003 SET character_set_client  = utf8mb4 */ ;
/*!50003 SET character_set_results = utf8mb4 */ ;
/*!50003 SET collation_connection  = utf8mb4_unicode_ci */ ;
/*!50003 SET @saved_sql_mode       = @@sql_mode */ ;
/*!50003 SET sql_mode              = 'IGNORE_SPACE,ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION' */ ;
DELIMITER ;;
/*!50003 CREATE*/ /*!50017 */ /*!50003 TRIGGER `leave_balance_sync_delete` AFTER DELETE ON `leaves` FOR EACH ROW UPDATE staff_leave_balance
  SET used_leaves = GREATEST(0, used_leaves - OLD.totalDays),
      remaining_leaves = GREATEST(0, total_allowed - used_leaves)
  WHERE OLD.applicantType = 'faculty' AND OLD.status = 'approved'
    AND staff_id = OLD.applicantId AND leave_type = OLD.leaveType */;;
DELIMITER ;
/*!50003 SET sql_mode              = @saved_sql_mode */ ;
/*!50003 SET character_set_client  = @saved_cs_client */ ;
/*!50003 SET character_set_results = @saved_cs_results */ ;
/*!50003 SET collation_connection  = @saved_col_connection */ ;

--
-- Table structure for table `mentor_allocations`
--

DROP TABLE IF EXISTS `mentor_allocations`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `mentor_allocations` (
  `id` int NOT NULL AUTO_INCREMENT,
  `faculty_id` int NOT NULL,
  `student_id` int NOT NULL,
  `academic_year` varchar(20) NOT NULL,
  `assigned_by` int DEFAULT NULL,
  `assigned_at` datetime DEFAULT NULL,
  `status` enum('active','inactive') DEFAULT 'active',
  PRIMARY KEY (`id`),
  KEY `faculty_id` (`faculty_id`),
  KEY `student_id` (`student_id`),
  CONSTRAINT `mentor_allocations_ibfk_1` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`),
  CONSTRAINT `mentor_allocations_ibfk_2` FOREIGN KEY (`student_id`) REFERENCES `student_profile` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=545 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `password_reset_codes`
--

DROP TABLE IF EXISTS `password_reset_codes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `password_reset_codes` (
  `email` varchar(191) NOT NULL,
  `code_hash` char(64) NOT NULL,
  `expires_at` datetime NOT NULL,
  `attempts` int NOT NULL DEFAULT '0',
  `sent_at` datetime NOT NULL,
  `window_start` datetime NOT NULL,
  `sent_count` int NOT NULL DEFAULT '1',
  PRIMARY KEY (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `past_access_requests`
--

DROP TABLE IF EXISTS `past_access_requests`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `past_access_requests` (
  `id` int NOT NULL AUTO_INCREMENT,
  `hodId` int NOT NULL,
  `departmentId` int NOT NULL,
  `reason` varchar(500) NOT NULL,
  `status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `decidedBy` varchar(150) DEFAULT NULL,
  `decidedAt` datetime DEFAULT NULL,
  `expiresAt` datetime DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `past_access_requests_hod_id_student_id` (`hodId`),
  KEY `past_access_requests_hod_id` (`hodId`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `period_configs`
--

DROP TABLE IF EXISTS `period_configs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `period_configs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `periods` json NOT NULL,
  `workingDays` json NOT NULL,
  `isDefault` tinyint(1) DEFAULT '0',
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `period_slots`
--

DROP TABLE IF EXISTS `period_slots`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `period_slots` (
  `id` int NOT NULL AUTO_INCREMENT COMMENT 'Period ID (1=I, 2=II, 4=III, 6=IV, 7=V, 9=VI, 10=VII; 3,5,8 are breaks)',
  `slot_order` int NOT NULL COMMENT 'Order of the slot in the day',
  `slot_type` enum('teaching','break') DEFAULT 'teaching' COMMENT 'Type of slot',
  `period_number` int DEFAULT NULL COMMENT 'Period number (1-7)',
  `period_label` varchar(20) NOT NULL COMMENT 'e.g. "I", "II", "III", "Tea Break", "Lunch"',
  `start_time` time NOT NULL COMMENT 'Period start time',
  `end_time` time NOT NULL COMMENT 'Period end time',
  `duration_minutes` int NOT NULL COMMENT 'Duration in minutes',
  `break_name` varchar(50) DEFAULT NULL COMMENT 'Name if this is a break',
  `is_active` tinyint(1) DEFAULT '1' COMMENT 'Is this slot active',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=11 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `period_topic_log`
--

DROP TABLE IF EXISTS `period_topic_log`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `period_topic_log` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `attendance_date` datetime NOT NULL COMMENT 'Date of the class held',
  `period_slot_id` int NOT NULL COMMENT 'FK -> period_slots.id (period number I, II, III, etc.)',
  `faculty_id` int NOT NULL COMMENT 'FK -> faculty_profiles.faculty_id (teaching faculty)',
  `class_id` int NOT NULL COMMENT 'FK -> classes.id (class where taught)',
  `subject_id` int NOT NULL COMMENT 'FK -> subjects.id (subject taught)',
  `lesson_plan_id` int NOT NULL COMMENT 'FK -> course_lesson_plans.id (the lesson plan topic taught)',
  `co_number` varchar(20) DEFAULT NULL COMMENT 'Course Outcome covered (denormalized from course_lesson_plans)',
  `btl` varchar(100) DEFAULT NULL COMMENT 'Bloom TAX Level covered (denormalized from course_lesson_plans)',
  `is_deviation` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1 if faculty taught a different topic than planned for this period',
  `deviation_note` text COMMENT 'Reason for teaching different topic (if is_deviation=1)',
  `master_slot_id` int DEFAULT NULL COMMENT 'FK -> timetable_master_slots.id (direct reference to timetable slot for performance)',
  `created_by` int DEFAULT NULL COMMENT 'User ID who created this log entry',
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_period_log` (`attendance_date`,`period_slot_id`,`faculty_id`,`class_id`,`subject_id`),
  KEY `master_slot_id` (`master_slot_id`),
  KEY `idx_lesson_plan` (`lesson_plan_id`),
  KEY `idx_faculty_date` (`faculty_id`,`attendance_date`),
  KEY `idx_subject_date` (`subject_id`,`attendance_date`),
  KEY `idx_class_date` (`class_id`,`attendance_date`),
  KEY `idx_date_faculty_subject` (`attendance_date`,`faculty_id`,`subject_id`),
  CONSTRAINT `period_topic_log_ibfk_1` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE,
  CONSTRAINT `period_topic_log_ibfk_2` FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `period_topic_log_ibfk_3` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `period_topic_log_ibfk_4` FOREIGN KEY (`lesson_plan_id`) REFERENCES `course_lesson_plans` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `period_topic_log_ibfk_5` FOREIGN KEY (`master_slot_id`) REFERENCES `timetable_master_slots` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `placement_drives`
--

DROP TABLE IF EXISTS `placement_drives`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `placement_drives` (
  `id` int NOT NULL AUTO_INCREMENT,
  `company_name` varchar(150) NOT NULL,
  `position` varchar(150) NOT NULL,
  `package` varchar(50) NOT NULL,
  `date` date DEFAULT NULL,
  `description` text,
  `department_id` int DEFAULT NULL,
  `students_placed` int DEFAULT '0',
  `created_by` int DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=14 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `portfolio_notifications`
--

DROP TABLE IF EXISTS `portfolio_notifications`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `portfolio_notifications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `recipientId` int NOT NULL,
  `senderId` int NOT NULL,
  `senderName` varchar(150) DEFAULT NULL,
  `referenceId` int NOT NULL,
  `referenceType` enum('sport','event','certification','project') NOT NULL,
  `type` enum('submission','update') DEFAULT 'submission',
  `title` varchar(200) NOT NULL,
  `message` text,
  `isRead` tinyint(1) DEFAULT '0',
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `recipientId` (`recipientId`),
  KEY `senderId` (`senderId`),
  CONSTRAINT `portfolio_notifications_ibfk_1` FOREIGN KEY (`recipientId`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE,
  CONSTRAINT `portfolio_notifications_ibfk_2` FOREIGN KEY (`senderId`) REFERENCES `student_profile` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `principal_events`
--

DROP TABLE IF EXISTS `principal_events`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `principal_events` (
  `id` int NOT NULL AUTO_INCREMENT,
  `title` varchar(150) NOT NULL,
  `category` varchar(30) NOT NULL,
  `event_date` date NOT NULL,
  `start_time` varchar(5) DEFAULT NULL,
  `venue` varchar(150) DEFAULT NULL,
  `notes` varchar(500) DEFAULT NULL,
  `created_by` varchar(100) DEFAULT NULL,
  `reminded_eve` tinyint(1) NOT NULL DEFAULT '0',
  `reminded_day` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  `department_id` int DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `promotion_runs`
--

DROP TABLE IF EXISTS `promotion_runs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `promotion_runs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `departmentId` int NOT NULL,
  `batch` varchar(20) NOT NULL,
  `fromSemester` int NOT NULL,
  `toSemester` int NOT NULL,
  `academicYear` varchar(9) NOT NULL,
  `performedBy` varchar(150) NOT NULL,
  `status` enum('done','undone') DEFAULT 'done',
  `undoneBy` varchar(150) DEFAULT NULL,
  `undoneAt` datetime DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=86 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `push_notifications`
--

DROP TABLE IF EXISTS `push_notifications`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `push_notifications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `recipient_type` enum('faculty','department-admin','student','executiveadmin','superadmin','all','vice-principal') NOT NULL,
  `recipient_id` int DEFAULT NULL,
  `department_id` int DEFAULT NULL,
  `category` enum('pending_attendance','attendance_correction','attendance_approval','hour_alteration','course_plan','leave','general') NOT NULL DEFAULT 'general',
  `title` varchar(200) NOT NULL,
  `message` text NOT NULL,
  `action_url` varchar(300) DEFAULT NULL,
  `reference_id` int DEFAULT NULL,
  `is_read` tinyint(1) NOT NULL DEFAULT '0',
  `read_at` datetime DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=1267 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `push_subscriptions`
--

DROP TABLE IF EXISTS `push_subscriptions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `push_subscriptions` (
  `endpoint_hash` char(64) NOT NULL,
  `endpoint` text NOT NULL,
  `p256dh` varchar(200) NOT NULL,
  `auth` varchar(100) NOT NULL,
  `principal` varchar(40) NOT NULL,
  `session_hash` char(64) NOT NULL,
  `recipient_type` varchar(30) NOT NULL,
  `recipient_id` int NOT NULL,
  `department_id` int DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`endpoint_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `question_papers`
--

DROP TABLE IF EXISTS `question_papers`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `question_papers` (
  `id` int NOT NULL AUTO_INCREMENT,
  `facultyId` int NOT NULL,
  `subject` varchar(255) NOT NULL,
  `code` varchar(20) NOT NULL,
  `semester` varchar(10) DEFAULT NULL,
  `uploadedOn` date DEFAULT NULL,
  `status` enum('pending','uploaded','approved') DEFAULT 'pending',
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `roles`
--

DROP TABLE IF EXISTS `roles`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `roles` (
  `role_id` int NOT NULL,
  `role_name` varchar(50) NOT NULL,
  PRIMARY KEY (`role_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `rooms`
--

DROP TABLE IF EXISTS `rooms`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `rooms` (
  `id` int NOT NULL AUTO_INCREMENT,
  `room_number` varchar(50) NOT NULL,
  `room_name` varchar(255) NOT NULL,
  `department_id` int NOT NULL,
  `room_type` enum('classroom','lab','seminar_hall','auditorium') NOT NULL DEFAULT 'classroom',
  `capacity` int DEFAULT NULL,
  `floor_number` int DEFAULT NULL,
  `building` varchar(100) DEFAULT NULL,
  `has_projector` tinyint(1) DEFAULT '0',
  `has_ac` tinyint(1) DEFAULT '0',
  `has_smart_board` tinyint(1) DEFAULT '0',
  `equipment_details` text,
  `is_active` tinyint(1) DEFAULT '1',
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `room_number` (`room_number`),
  KEY `department_id` (`department_id`),
  CONSTRAINT `rooms_ibfk_1` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=7 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `staff_attendance_entry`
--

DROP TABLE IF EXISTS `staff_attendance_entry`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `staff_attendance_entry` (
  `staff_attendance_id` int NOT NULL AUTO_INCREMENT,
  `staff_id` int NOT NULL,
  `department_id` int NOT NULL,
  `subject_id` int DEFAULT NULL,
  `class_section_id` int DEFAULT NULL,
  `work_date` datetime NOT NULL,
  `period_session_number` tinyint DEFAULT NULL,
  `attendance_status` enum('Present','Absent','Late','Half-Day','On-Leave','On-Duty') NOT NULL,
  `check_in_time` time DEFAULT NULL,
  `check_out_time` time DEFAULT NULL,
  `marked_timestamp` datetime DEFAULT NULL,
  PRIMARY KEY (`staff_attendance_id`),
  KEY `staff_id` (`staff_id`),
  KEY `department_id` (`department_id`),
  KEY `subject_id` (`subject_id`),
  KEY `class_section_id` (`class_section_id`),
  CONSTRAINT `fk_staff_attendance_faculty` FOREIGN KEY (`staff_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE,
  CONSTRAINT `staff_attendance_entry_ibfk_2` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `staff_attendance_entry_ibfk_3` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `staff_attendance_entry_ibfk_4` FOREIGN KEY (`class_section_id`) REFERENCES `classes` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=2159 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `staff_leave_balance`
--

DROP TABLE IF EXISTS `staff_leave_balance`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `staff_leave_balance` (
  `balance_id` int NOT NULL AUTO_INCREMENT,
  `staff_id` int NOT NULL,
  `leave_type` enum('Medical','Casual','Earned','On-Duty','Personal','Maternity','Comp-Off') NOT NULL,
  `total_allowed` decimal(5,1) DEFAULT '0.0',
  `used_leaves` decimal(5,1) DEFAULT '0.0',
  `remaining_leaves` decimal(5,1) DEFAULT NULL,
  PRIMARY KEY (`balance_id`),
  KEY `staff_id` (`staff_id`),
  CONSTRAINT `staff_leave_balance_ibfk_1` FOREIGN KEY (`staff_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `student_attendance`
--

DROP TABLE IF EXISTS `student_attendance`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `student_attendance` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `student_id` int NOT NULL,
  `class_id` int NOT NULL,
  `subject_id` int NOT NULL,
  `faculty_id` int NOT NULL,
  `master_slot_id` int DEFAULT NULL,
  `attendance_date` date NOT NULL,
  `period_slot_id` int NOT NULL,
  `period_number` tinyint unsigned NOT NULL,
  `academic_year` varchar(9) NOT NULL,
  `semester` tinyint unsigned NOT NULL,
  `status` enum('present','absent','late','od','medical_leave','duty_leave') NOT NULL DEFAULT 'absent',
  `is_lab_session` tinyint NOT NULL DEFAULT '0',
  `lab_group` varchar(20) DEFAULT NULL,
  `session_type` enum('theory','lab','tutorial','activity','project') NOT NULL DEFAULT 'theory',
  `marked_by` int NOT NULL,
  `marked_at` datetime NOT NULL,
  `is_modified` tinyint NOT NULL DEFAULT '0',
  `modified_by` int DEFAULT NULL,
  `modified_at` datetime DEFAULT NULL,
  `remarks` varchar(255) DEFAULT NULL,
  `lesson_plan_id` int DEFAULT NULL,
  `approval_status` enum('draft','submitted','approved','correction_requested','rejected') NOT NULL DEFAULT 'submitted',
  `approved_by` int DEFAULT NULL,
  `approved_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_std_attendance` (`student_id`,`attendance_date`,`period_slot_id`,`subject_id`),
  KEY `class_id` (`class_id`),
  KEY `subject_id` (`subject_id`),
  KEY `faculty_id` (`faculty_id`),
  KEY `master_slot_id` (`master_slot_id`),
  KEY `period_slot_id` (`period_slot_id`),
  KEY `lesson_plan_id` (`lesson_plan_id`),
  CONSTRAINT `student_attendance_ibfk_1` FOREIGN KEY (`student_id`) REFERENCES `student_profile` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `student_attendance_ibfk_2` FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `student_attendance_ibfk_3` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `student_attendance_ibfk_4` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE,
  CONSTRAINT `student_attendance_ibfk_5` FOREIGN KEY (`master_slot_id`) REFERENCES `timetable_master_slots` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `student_attendance_ibfk_6` FOREIGN KEY (`period_slot_id`) REFERENCES `period_slots` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `student_attendance_ibfk_7` FOREIGN KEY (`lesson_plan_id`) REFERENCES `course_lesson_plans` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=280799 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!50003 SET @saved_cs_client      = @@character_set_client */ ;
/*!50003 SET @saved_cs_results     = @@character_set_results */ ;
/*!50003 SET @saved_col_connection = @@collation_connection */ ;
/*!50003 SET character_set_client  = utf8mb4 */ ;
/*!50003 SET character_set_results = utf8mb4 */ ;
/*!50003 SET collation_connection  = utf8mb4_unicode_ci */ ;
/*!50003 SET @saved_sql_mode       = @@sql_mode */ ;
/*!50003 SET sql_mode              = 'IGNORE_SPACE,ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION' */ ;
DELIMITER ;;
/*!50003 CREATE*/ /*!50017 */ /*!50003 TRIGGER `lock_student_attendance_insert` BEFORE INSERT ON `student_attendance` FOR EACH ROW IF @cn_restore IS NULL AND (EXISTS (SELECT 1 FROM student_semester_history h WHERE h.studentId = NEW.student_id
  AND h.undoneAt IS NULL AND h.outcome <> 'detained' AND h.fromSemester >= NEW.semester)) THEN
          SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'View only: the student was promoted, so records of that semester cannot be changed.';
        END IF */;;
DELIMITER ;
/*!50003 SET sql_mode              = @saved_sql_mode */ ;
/*!50003 SET character_set_client  = @saved_cs_client */ ;
/*!50003 SET character_set_results = @saved_cs_results */ ;
/*!50003 SET collation_connection  = @saved_col_connection */ ;
/*!50003 SET @saved_cs_client      = @@character_set_client */ ;
/*!50003 SET @saved_cs_results     = @@character_set_results */ ;
/*!50003 SET @saved_col_connection = @@collation_connection */ ;
/*!50003 SET character_set_client  = utf8mb4 */ ;
/*!50003 SET character_set_results = utf8mb4 */ ;
/*!50003 SET collation_connection  = utf8mb4_unicode_ci */ ;
/*!50003 SET @saved_sql_mode       = @@sql_mode */ ;
/*!50003 SET sql_mode              = 'IGNORE_SPACE,ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION' */ ;
DELIMITER ;;
/*!50003 CREATE*/ /*!50017 */ /*!50003 TRIGGER `lock_student_attendance_update` BEFORE UPDATE ON `student_attendance` FOR EACH ROW IF @cn_restore IS NULL AND (EXISTS (SELECT 1 FROM student_semester_history h WHERE h.studentId = OLD.student_id
  AND h.undoneAt IS NULL AND h.outcome <> 'detained' AND h.fromSemester >= OLD.semester) OR EXISTS (SELECT 1 FROM student_semester_history h WHERE h.studentId = NEW.student_id
  AND h.undoneAt IS NULL AND h.outcome <> 'detained' AND h.fromSemester >= NEW.semester)) THEN
          SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'View only: the student was promoted, so records of that semester cannot be changed.';
        END IF */;;
DELIMITER ;
/*!50003 SET sql_mode              = @saved_sql_mode */ ;
/*!50003 SET character_set_client  = @saved_cs_client */ ;
/*!50003 SET character_set_results = @saved_cs_results */ ;
/*!50003 SET collation_connection  = @saved_col_connection */ ;
/*!50003 SET @saved_cs_client      = @@character_set_client */ ;
/*!50003 SET @saved_cs_results     = @@character_set_results */ ;
/*!50003 SET @saved_col_connection = @@collation_connection */ ;
/*!50003 SET character_set_client  = utf8mb4 */ ;
/*!50003 SET character_set_results = utf8mb4 */ ;
/*!50003 SET collation_connection  = utf8mb4_unicode_ci */ ;
/*!50003 SET @saved_sql_mode       = @@sql_mode */ ;
/*!50003 SET sql_mode              = 'IGNORE_SPACE,ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION' */ ;
DELIMITER ;;
/*!50003 CREATE*/ /*!50017 */ /*!50003 TRIGGER `lock_student_attendance_delete` BEFORE DELETE ON `student_attendance` FOR EACH ROW IF @cn_restore IS NULL AND (EXISTS (SELECT 1 FROM student_semester_history h WHERE h.studentId = OLD.student_id
  AND h.undoneAt IS NULL AND h.outcome <> 'detained' AND h.fromSemester >= OLD.semester)) THEN
          SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'View only: the student was promoted, so records of that semester cannot be changed.';
        END IF */;;
DELIMITER ;
/*!50003 SET sql_mode              = @saved_sql_mode */ ;
/*!50003 SET character_set_client  = @saved_cs_client */ ;
/*!50003 SET character_set_results = @saved_cs_results */ ;
/*!50003 SET collation_connection  = @saved_col_connection */ ;

--
-- Table structure for table `student_attendance_entry`
--

DROP TABLE IF EXISTS `student_attendance_entry`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `student_attendance_entry` (
  `attendance_id` int NOT NULL AUTO_INCREMENT,
  `student_id` int NOT NULL,
  `subject_id` int NOT NULL,
  `class_section_id` int NOT NULL,
  `faculty_id` int NOT NULL,
  `class_date` datetime NOT NULL,
  `period_session_number` int NOT NULL,
  `attendance_status` enum('Present','Absent','Late','On-Duty') NOT NULL,
  `marked_timestamp` datetime DEFAULT NULL,
  PRIMARY KEY (`attendance_id`),
  KEY `student_id` (`student_id`),
  KEY `subject_id` (`subject_id`),
  KEY `class_section_id` (`class_section_id`),
  KEY `faculty_id` (`faculty_id`),
  KEY `period_session_number` (`period_session_number`),
  CONSTRAINT `student_attendance_entry_ibfk_1` FOREIGN KEY (`student_id`) REFERENCES `student_profile` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `student_attendance_entry_ibfk_2` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `student_attendance_entry_ibfk_3` FOREIGN KEY (`class_section_id`) REFERENCES `classes` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `student_attendance_entry_ibfk_4` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE,
  CONSTRAINT `student_attendance_entry_ibfk_5` FOREIGN KEY (`period_session_number`) REFERENCES `period_slots` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `student_bio`
--

DROP TABLE IF EXISTS `student_bio`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `student_bio` (
  `id` int NOT NULL AUTO_INCREMENT,
  `studentId` int NOT NULL,
  `alternatePhone` varchar(20) DEFAULT NULL,
  `linkedinUrl` varchar(255) DEFAULT NULL,
  `dateOfBirth` date DEFAULT NULL,
  `bloodGroup` enum('A+','A-','B+','B-','AB+','AB-','O+','O-') DEFAULT NULL,
  `nationality` varchar(60) DEFAULT NULL,
  `religion` varchar(60) DEFAULT NULL,
  `category` varchar(30) DEFAULT NULL,
  `aadharNo` varchar(20) DEFAULT NULL,
  `motherTongue` varchar(60) DEFAULT NULL,
  `residenceType` enum('hosteller','day_scholar','other') DEFAULT NULL,
  `address` json DEFAULT NULL,
  `permanentAddress` json DEFAULT NULL,
  `parentinfo` json DEFAULT NULL,
  `references` json DEFAULT NULL,
  `family_photo` varchar(255) DEFAULT NULL,
  `siblings` json DEFAULT NULL,
  `previousEducation` json DEFAULT NULL,
  `scholarshipDetails` json DEFAULT NULL,
  `documents` json DEFAULT NULL,
  `academics` json DEFAULT NULL,
  `records` json DEFAULT NULL,
  `extraCurricular` json DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `studentId` (`studentId`),
  CONSTRAINT `student_bio_ibfk_1` FOREIGN KEY (`studentId`) REFERENCES `student_profile` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=864 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `student_certifications`
--

DROP TABLE IF EXISTS `student_certifications`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `student_certifications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `studentId` int NOT NULL,
  `name` varchar(200) NOT NULL,
  `issuer` varchar(150) NOT NULL,
  `issueDate` date NOT NULL,
  `expiryDate` date DEFAULT NULL,
  `credentialId` varchar(100) DEFAULT NULL,
  `credentialUrl` varchar(500) DEFAULT NULL,
  `skills` json DEFAULT NULL,
  `documentUrl` varchar(500) DEFAULT NULL,
  `approvalStatus` enum('pending','approved','rejected') DEFAULT 'pending',
  `approvedById` int DEFAULT NULL,
  `approvalRemarks` varchar(500) DEFAULT NULL,
  `approvalDate` datetime DEFAULT NULL,
  `classId` int DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `studentId` (`studentId`),
  KEY `approvedById` (`approvedById`),
  CONSTRAINT `student_certifications_ibfk_1` FOREIGN KEY (`studentId`) REFERENCES `student_profile` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `student_certifications_ibfk_2` FOREIGN KEY (`approvedById`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=91 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `student_events`
--

DROP TABLE IF EXISTS `student_events`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `student_events` (
  `id` int NOT NULL AUTO_INCREMENT,
  `studentId` int NOT NULL,
  `eventName` varchar(200) NOT NULL,
  `eventType` enum('cultural','technical','sports','social','workshop','seminar','other') DEFAULT 'other',
  `organizer` varchar(150) DEFAULT NULL,
  `eventDate` date NOT NULL,
  `role` enum('participant','organizer','volunteer','speaker','judge','other') DEFAULT 'participant',
  `achievement` varchar(300) DEFAULT NULL,
  `level` enum('college','district','state','national','international') DEFAULT 'college',
  `certificateUrl` varchar(500) DEFAULT NULL,
  `approvalStatus` enum('pending','approved','rejected') DEFAULT 'pending',
  `approvedById` int DEFAULT NULL,
  `approvalRemarks` varchar(500) DEFAULT NULL,
  `approvalDate` datetime DEFAULT NULL,
  `classId` int DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `studentId` (`studentId`),
  KEY `approvedById` (`approvedById`),
  CONSTRAINT `student_events_ibfk_1` FOREIGN KEY (`studentId`) REFERENCES `student_profile` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `student_events_ibfk_2` FOREIGN KEY (`approvedById`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=91 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `student_internal_marks`
--

DROP TABLE IF EXISTS `student_internal_marks`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `student_internal_marks` (
  `id` int NOT NULL AUTO_INCREMENT,
  `studentId` int NOT NULL,
  `subjectId` int NOT NULL,
  `semester` int NOT NULL,
  `academicYear` varchar(9) NOT NULL,
  `internalNumber` int NOT NULL,
  `internalScore` decimal(5,2) DEFAULT '0.00',
  `assessmentScore` decimal(5,2) DEFAULT '0.00',
  `totalScore` decimal(5,2) DEFAULT '0.00',
  `remarks` varchar(255) DEFAULT NULL,
  `classId` int DEFAULT NULL,
  `internal100` decimal(5,2) DEFAULT NULL,
  `assignment1` decimal(5,2) DEFAULT NULL,
  `assignment2` decimal(5,2) DEFAULT NULL,
  `presentHours` int DEFAULT NULL,
  `attendancePercentage` decimal(5,2) DEFAULT NULL,
  `status` enum('draft','submitted','verified','published','rejected') NOT NULL DEFAULT 'draft',
  `submitted_by` int DEFAULT NULL,
  `submitted_at` datetime DEFAULT NULL,
  `verified_by` int DEFAULT NULL,
  `verified_at` datetime DEFAULT NULL,
  `published_at` datetime DEFAULT NULL,
  `exam_cell_remarks` text,
  `workHours` int DEFAULT '60',
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `studentId` (`studentId`),
  KEY `subjectId` (`subjectId`),
  KEY `submitted_by` (`submitted_by`),
  CONSTRAINT `student_internal_marks_ibfk_1` FOREIGN KEY (`studentId`) REFERENCES `student_profile` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `student_internal_marks_ibfk_2` FOREIGN KEY (`subjectId`) REFERENCES `subjects` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `student_internal_marks_ibfk_3` FOREIGN KEY (`submitted_by`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=4141 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!50003 SET @saved_cs_client      = @@character_set_client */ ;
/*!50003 SET @saved_cs_results     = @@character_set_results */ ;
/*!50003 SET @saved_col_connection = @@collation_connection */ ;
/*!50003 SET character_set_client  = utf8mb4 */ ;
/*!50003 SET character_set_results = utf8mb4 */ ;
/*!50003 SET collation_connection  = utf8mb4_unicode_ci */ ;
/*!50003 SET @saved_sql_mode       = @@sql_mode */ ;
/*!50003 SET sql_mode              = 'IGNORE_SPACE,ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION' */ ;
DELIMITER ;;
/*!50003 CREATE*/ /*!50017 */ /*!50003 TRIGGER `lock_student_internal_marks_insert` BEFORE INSERT ON `student_internal_marks` FOR EACH ROW IF @cn_restore IS NULL AND (EXISTS (SELECT 1 FROM student_semester_history h WHERE h.studentId = NEW.studentId
  AND h.undoneAt IS NULL AND h.outcome <> 'detained' AND h.fromSemester >= NEW.semester)) THEN
          SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'View only: the student was promoted, so records of that semester cannot be changed.';
        END IF */;;
DELIMITER ;
/*!50003 SET sql_mode              = @saved_sql_mode */ ;
/*!50003 SET character_set_client  = @saved_cs_client */ ;
/*!50003 SET character_set_results = @saved_cs_results */ ;
/*!50003 SET collation_connection  = @saved_col_connection */ ;
/*!50003 SET @saved_cs_client      = @@character_set_client */ ;
/*!50003 SET @saved_cs_results     = @@character_set_results */ ;
/*!50003 SET @saved_col_connection = @@collation_connection */ ;
/*!50003 SET character_set_client  = utf8mb4 */ ;
/*!50003 SET character_set_results = utf8mb4 */ ;
/*!50003 SET collation_connection  = utf8mb4_unicode_ci */ ;
/*!50003 SET @saved_sql_mode       = @@sql_mode */ ;
/*!50003 SET sql_mode              = 'IGNORE_SPACE,ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION' */ ;
DELIMITER ;;
/*!50003 CREATE*/ /*!50017 */ /*!50003 TRIGGER `lock_student_internal_marks_update` BEFORE UPDATE ON `student_internal_marks` FOR EACH ROW IF @cn_restore IS NULL AND (EXISTS (SELECT 1 FROM student_semester_history h WHERE h.studentId = OLD.studentId
  AND h.undoneAt IS NULL AND h.outcome <> 'detained' AND h.fromSemester >= OLD.semester) OR EXISTS (SELECT 1 FROM student_semester_history h WHERE h.studentId = NEW.studentId
  AND h.undoneAt IS NULL AND h.outcome <> 'detained' AND h.fromSemester >= NEW.semester)) THEN
          SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'View only: the student was promoted, so records of that semester cannot be changed.';
        END IF */;;
DELIMITER ;
/*!50003 SET sql_mode              = @saved_sql_mode */ ;
/*!50003 SET character_set_client  = @saved_cs_client */ ;
/*!50003 SET character_set_results = @saved_cs_results */ ;
/*!50003 SET collation_connection  = @saved_col_connection */ ;
/*!50003 SET @saved_cs_client      = @@character_set_client */ ;
/*!50003 SET @saved_cs_results     = @@character_set_results */ ;
/*!50003 SET @saved_col_connection = @@collation_connection */ ;
/*!50003 SET character_set_client  = utf8mb4 */ ;
/*!50003 SET character_set_results = utf8mb4 */ ;
/*!50003 SET collation_connection  = utf8mb4_unicode_ci */ ;
/*!50003 SET @saved_sql_mode       = @@sql_mode */ ;
/*!50003 SET sql_mode              = 'IGNORE_SPACE,ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION' */ ;
DELIMITER ;;
/*!50003 CREATE*/ /*!50017 */ /*!50003 TRIGGER `lock_student_internal_marks_delete` BEFORE DELETE ON `student_internal_marks` FOR EACH ROW IF @cn_restore IS NULL AND (EXISTS (SELECT 1 FROM student_semester_history h WHERE h.studentId = OLD.studentId
  AND h.undoneAt IS NULL AND h.outcome <> 'detained' AND h.fromSemester >= OLD.semester)) THEN
          SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'View only: the student was promoted, so records of that semester cannot be changed.';
        END IF */;;
DELIMITER ;
/*!50003 SET sql_mode              = @saved_sql_mode */ ;
/*!50003 SET character_set_client  = @saved_cs_client */ ;
/*!50003 SET character_set_results = @saved_cs_results */ ;
/*!50003 SET collation_connection  = @saved_col_connection */ ;

--
-- Table structure for table `student_leaves`
--

DROP TABLE IF EXISTS `student_leaves`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `student_leaves` (
  `id` int NOT NULL AUTO_INCREMENT,
  `studentId` int NOT NULL,
  `classId` int DEFAULT NULL,
  `leaveType` enum('Medical','Casual','On-Duty','Special','Other','Leave','Personal','Earned') NOT NULL DEFAULT 'Casual',
  `leaveSubType` varchar(100) DEFAULT NULL,
  `attachment` varchar(255) DEFAULT NULL,
  `startDate` date NOT NULL,
  `endDate` date NOT NULL,
  `totalDays` decimal(4,1) NOT NULL,
  `reason` text NOT NULL,
  `overall_status` enum('pending','approved','rejected','cancelled') DEFAULT 'pending',
  `submitted_to` enum('Class Incharge','Faculty Advisor','HOD') DEFAULT 'Class Incharge',
  `class_incharge_approval_status` enum('pending','approved','rejected') DEFAULT 'pending',
  `class_incharge_id` int DEFAULT NULL,
  `class_incharge_remarks` text,
  `class_incharge_approval_date` datetime DEFAULT NULL,
  `department_admin_approval_status` enum('pending','approved','rejected') DEFAULT 'pending',
  `department_admin_id` int DEFAULT NULL,
  `department_admin_remarks` text,
  `department_admin_approval_date` datetime DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `studentId` (`studentId`),
  KEY `classId` (`classId`),
  KEY `class_incharge_id` (`class_incharge_id`),
  KEY `department_admin_id` (`department_admin_id`),
  CONSTRAINT `student_leaves_ibfk_1` FOREIGN KEY (`studentId`) REFERENCES `student_profile` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `student_leaves_ibfk_2` FOREIGN KEY (`classId`) REFERENCES `classes` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `student_leaves_ibfk_3` FOREIGN KEY (`class_incharge_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `student_leaves_ibfk_4` FOREIGN KEY (`department_admin_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=79 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `student_marks`
--

DROP TABLE IF EXISTS `student_marks`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `student_marks` (
  `id` int NOT NULL AUTO_INCREMENT,
  `studentId` int NOT NULL,
  `subjectId` int NOT NULL,
  `semester` int NOT NULL,
  `academicYear` varchar(9) NOT NULL,
  `internalMarks` decimal(5,2) DEFAULT '0.00',
  `externalMarks` decimal(5,2) DEFAULT '0.00',
  `totalMarks` decimal(5,2) DEFAULT '0.00',
  `grade` enum('A+','A','A-','B+','B','B-','C+','C','C-','D','F') DEFAULT NULL,
  `gradePoints` decimal(4,2) DEFAULT NULL,
  `credits` int NOT NULL DEFAULT '4',
  `status` enum('pass','fail','absent','withheld','pending') DEFAULT 'pending',
  `remarks` varchar(255) DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `studentId` (`studentId`),
  KEY `subjectId` (`subjectId`),
  CONSTRAINT `student_marks_ibfk_1` FOREIGN KEY (`studentId`) REFERENCES `student_profile` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `student_marks_ibfk_2` FOREIGN KEY (`subjectId`) REFERENCES `subjects` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=1561 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!50003 SET @saved_cs_client      = @@character_set_client */ ;
/*!50003 SET @saved_cs_results     = @@character_set_results */ ;
/*!50003 SET @saved_col_connection = @@collation_connection */ ;
/*!50003 SET character_set_client  = utf8mb4 */ ;
/*!50003 SET character_set_results = utf8mb4 */ ;
/*!50003 SET collation_connection  = utf8mb4_unicode_ci */ ;
/*!50003 SET @saved_sql_mode       = @@sql_mode */ ;
/*!50003 SET sql_mode              = 'IGNORE_SPACE,ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION' */ ;
DELIMITER ;;
/*!50003 CREATE*/ /*!50017 */ /*!50003 TRIGGER `lock_student_marks_update` BEFORE UPDATE ON `student_marks` FOR EACH ROW IF @cn_restore IS NULL AND (EXISTS (SELECT 1 FROM student_semester_history h WHERE h.studentId = OLD.studentId
  AND h.undoneAt IS NULL AND h.outcome <> 'detained' AND h.fromSemester >= OLD.semester) OR EXISTS (SELECT 1 FROM student_semester_history h WHERE h.studentId = NEW.studentId
  AND h.undoneAt IS NULL AND h.outcome <> 'detained' AND h.fromSemester >= NEW.semester)) THEN
          SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'View only: the student was promoted, so records of that semester cannot be changed.';
        END IF */;;
DELIMITER ;
/*!50003 SET sql_mode              = @saved_sql_mode */ ;
/*!50003 SET character_set_client  = @saved_cs_client */ ;
/*!50003 SET character_set_results = @saved_cs_results */ ;
/*!50003 SET collation_connection  = @saved_col_connection */ ;
/*!50003 SET @saved_cs_client      = @@character_set_client */ ;
/*!50003 SET @saved_cs_results     = @@character_set_results */ ;
/*!50003 SET @saved_col_connection = @@collation_connection */ ;
/*!50003 SET character_set_client  = utf8mb4 */ ;
/*!50003 SET character_set_results = utf8mb4 */ ;
/*!50003 SET collation_connection  = utf8mb4_unicode_ci */ ;
/*!50003 SET @saved_sql_mode       = @@sql_mode */ ;
/*!50003 SET sql_mode              = 'IGNORE_SPACE,ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION' */ ;
DELIMITER ;;
/*!50003 CREATE*/ /*!50017 */ /*!50003 TRIGGER `lock_student_marks_delete` BEFORE DELETE ON `student_marks` FOR EACH ROW IF @cn_restore IS NULL AND (EXISTS (SELECT 1 FROM student_semester_history h WHERE h.studentId = OLD.studentId
  AND h.undoneAt IS NULL AND h.outcome <> 'detained' AND h.fromSemester >= OLD.semester)) THEN
          SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'View only: the student was promoted, so records of that semester cannot be changed.';
        END IF */;;
DELIMITER ;
/*!50003 SET sql_mode              = @saved_sql_mode */ ;
/*!50003 SET character_set_client  = @saved_cs_client */ ;
/*!50003 SET character_set_results = @saved_cs_results */ ;
/*!50003 SET collation_connection  = @saved_col_connection */ ;

--
-- Table structure for table `student_notifications`
--

DROP TABLE IF EXISTS `student_notifications`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `student_notifications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `studentId` int NOT NULL,
  `title` varchar(200) NOT NULL,
  `message` text NOT NULL,
  `type` enum('academic','leave','fee','general','disciplinary','attendance','result','approval','announcement') DEFAULT 'general',
  `priority` enum('low','medium','high','urgent') DEFAULT 'low',
  `referenceId` int DEFAULT NULL,
  `referenceType` varchar(50) DEFAULT NULL,
  `actionUrl` varchar(300) DEFAULT NULL,
  `isRead` tinyint(1) DEFAULT '0',
  `readAt` datetime DEFAULT NULL,
  `expiresAt` datetime DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `studentId` (`studentId`),
  CONSTRAINT `student_notifications_ibfk_1` FOREIGN KEY (`studentId`) REFERENCES `student_profile` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=111 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `student_profile`
--

DROP TABLE IF EXISTS `student_profile`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `student_profile` (
  `id` int NOT NULL AUTO_INCREMENT,
  `role_id` int NOT NULL,
  `studentId` varchar(30) NOT NULL,
  `rollNumber` varchar(30) NOT NULL,
  `admissionNo` varchar(30) DEFAULT NULL,
  `emisNo` varchar(50) DEFAULT NULL COMMENT 'Education Management Information System Number',
  `firstName` varchar(100) NOT NULL,
  `lastName` varchar(100) NOT NULL,
  `email` varchar(150) DEFAULT NULL,
  `phone` varchar(20) NOT NULL,
  `photo` varchar(255) DEFAULT 'default-student.png',
  `gender` enum('male','female','other') NOT NULL,
  `departmentId` int NOT NULL,
  `classId` int DEFAULT NULL,
  `lab_group` varchar(10) DEFAULT NULL,
  `batch` varchar(20) NOT NULL,
  `semester` tinyint NOT NULL,
  `year` varchar(10) DEFAULT NULL,
  `admissionDate` datetime DEFAULT NULL,
  `userId` int DEFAULT NULL,
  `admissionType` enum('regular','lateral','management') DEFAULT 'regular',
  `feeStatus` enum('paid','pending','partial') DEFAULT 'pending',
  `status` enum('active','inactive','graduated','dropped','suspended') DEFAULT 'active',
  `password` varchar(255) DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  `Name` varchar(201) GENERATED ALWAYS AS (concat(`firstName`,_utf8mb4' ',`lastName`)) VIRTUAL,
  `rollNo` varchar(30) GENERATED ALWAYS AS (`rollNumber`) VIRTUAL,
  `branch_department_id` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `studentId` (`studentId`),
  UNIQUE KEY `email` (`email`),
  UNIQUE KEY `emisNo` (`emisNo`),
  KEY `departmentId` (`departmentId`),
  KEY `classId` (`classId`),
  KEY `userId` (`userId`),
  CONSTRAINT `student_profile_ibfk_1` FOREIGN KEY (`departmentId`) REFERENCES `departments` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `student_profile_ibfk_2` FOREIGN KEY (`classId`) REFERENCES `classes` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `student_profile_ibfk_3` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=4609 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `student_projects`
--

DROP TABLE IF EXISTS `student_projects`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `student_projects` (
  `id` int NOT NULL AUTO_INCREMENT,
  `studentId` int NOT NULL,
  `title` varchar(200) DEFAULT NULL,
  `description` text,
  `role` varchar(100) DEFAULT NULL,
  `techStack` json DEFAULT NULL,
  `startDate` date DEFAULT NULL,
  `endDate` date DEFAULT NULL,
  `demoUrl` varchar(500) DEFAULT NULL,
  `repoUrl` varchar(500) DEFAULT NULL,
  `documentUrl` varchar(500) DEFAULT NULL,
  `status` enum('in-progress','completed','planned','paused') DEFAULT 'in-progress',
  `approvalStatus` enum('pending','approved','rejected') DEFAULT 'pending',
  `approvedById` int DEFAULT NULL,
  `approvalRemarks` varchar(500) DEFAULT NULL,
  `approvalDate` datetime DEFAULT NULL,
  `classId` int DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `studentId` (`studentId`),
  CONSTRAINT `student_projects_ibfk_1` FOREIGN KEY (`studentId`) REFERENCES `student_profile` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=91 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `student_queries`
--

DROP TABLE IF EXISTS `student_queries`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `student_queries` (
  `id` int NOT NULL AUTO_INCREMENT,
  `studentId` int NOT NULL,
  `facultyId` int NOT NULL,
  `subject` varchar(200) NOT NULL,
  `message` text NOT NULL,
  `reply` text,
  `status` enum('pending','replied') DEFAULT 'pending',
  `repliedAt` datetime DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `studentId` (`studentId`),
  CONSTRAINT `student_queries_ibfk_1` FOREIGN KEY (`studentId`) REFERENCES `student_profile` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=19 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `student_semester_history`
--

DROP TABLE IF EXISTS `student_semester_history`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `student_semester_history` (
  `id` int NOT NULL AUTO_INCREMENT,
  `runId` int NOT NULL,
  `studentId` int NOT NULL,
  `academicYear` varchar(9) NOT NULL,
  `fromSemester` int NOT NULL,
  `fromYear` varchar(10) DEFAULT NULL,
  `fromClassId` int DEFAULT NULL,
  `fromStatus` varchar(20) NOT NULL,
  `toSemester` int NOT NULL,
  `toYear` varchar(10) DEFAULT NULL,
  `toClassId` int DEFAULT NULL,
  `toStatus` varchar(20) NOT NULL,
  `outcome` enum('promoted','graduated','detained') NOT NULL,
  `undoneBy` varchar(150) DEFAULT NULL,
  `undoneAt` datetime DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `student_semester_history_student_id_from_semester` (`studentId`,`fromSemester`),
  KEY `student_semester_history_run_id` (`runId`)
) ENGINE=InnoDB AUTO_INCREMENT=4033 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `student_sports`
--

DROP TABLE IF EXISTS `student_sports`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `student_sports` (
  `id` int NOT NULL AUTO_INCREMENT,
  `studentId` int NOT NULL,
  `name` varchar(100) NOT NULL,
  `category` enum('Team Sports','Individual Sports','Aquatics','Combat Sports','Other') DEFAULT 'Other',
  `joinedDate` date NOT NULL,
  `status` enum('active','inactive') DEFAULT 'active',
  `achievements` varchar(500) DEFAULT NULL,
  `level` enum('college','district','state','national','international') DEFAULT 'college',
  `documentUrl` varchar(500) DEFAULT NULL,
  `approvalStatus` enum('pending','approved','rejected') DEFAULT 'pending',
  `approvedById` int DEFAULT NULL,
  `approvalRemarks` varchar(500) DEFAULT NULL,
  `approvalDate` datetime DEFAULT NULL,
  `classId` int DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `studentId` (`studentId`),
  KEY `approvedById` (`approvedById`),
  CONSTRAINT `student_sports_ibfk_1` FOREIGN KEY (`studentId`) REFERENCES `student_profile` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `student_sports_ibfk_2` FOREIGN KEY (`approvedById`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=37 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `subject_class_mappings`
--

DROP TABLE IF EXISTS `subject_class_mappings`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `subject_class_mappings` (
  `id` int NOT NULL AUTO_INCREMENT,
  `subject_id` int NOT NULL,
  `class_id` int NOT NULL,
  `department_id` int NOT NULL,
  `semester` int NOT NULL,
  `academic_year` varchar(9) DEFAULT NULL COMMENT 'Academic year e.g. 2024-2025',
  `is_core` tinyint(1) DEFAULT '1' COMMENT 'true = Core, false = Elective',
  `status` enum('active','inactive') DEFAULT 'active',
  `created_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_sub_class_map` (`subject_id`,`class_id`,`semester`,`academic_year`),
  KEY `subject_class_mappings_class_id_semester` (`class_id`,`semester`),
  KEY `subject_class_mappings_department_id_semester` (`department_id`,`semester`),
  KEY `subject_class_mappings_academic_year` (`academic_year`),
  CONSTRAINT `subject_class_mappings_ibfk_1` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `subject_class_mappings_ibfk_2` FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `subject_class_mappings_ibfk_3` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=731 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `subjects`
--

DROP TABLE IF EXISTS `subjects`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `subjects` (
  `id` int NOT NULL AUTO_INCREMENT,
  `subject_name` varchar(255) NOT NULL,
  `subject_code` varchar(20) NOT NULL,
  `department_id` int DEFAULT NULL COMMENT 'Department ID (null if available_to_all_departments is true)',
  `semester` int DEFAULT NULL,
  `sem_type` enum('odd','even') DEFAULT 'odd' COMMENT 'Odd or Even semester type',
  `batch` varchar(50) DEFAULT NULL COMMENT 'Batch year e.g. 2025, 2026',
  `academic_year` varchar(9) DEFAULT NULL COMMENT 'Academic year e.g. 2025-2026',
  `year` tinyint DEFAULT NULL COMMENT 'Academic year 1-4 (derived from semester)',
  `lab_name` varchar(100) DEFAULT NULL COMMENT 'Lab name - only for laboratory subjects',
  `credits` decimal(4,2) DEFAULT '4.00',
  `type` enum('Theory','Practical','Theory+Practical','Project','Seminar','Internship') DEFAULT 'Theory',
  `is_elective` tinyint(1) DEFAULT '0',
  `is_laboratory` tinyint(1) DEFAULT '0',
  `subject_category` enum('academic','library','sports','placement') DEFAULT 'academic' COMMENT 'Category of subject (academic/library/sports/placement)',
  `available_to_all_departments` tinyint(1) DEFAULT '0' COMMENT 'If true, subject is available to all departments regardless of department_id',
  `class_id` int DEFAULT NULL COMMENT 'Specific class if subject is class-specific, NULL for department-wide',
  `created_by` int DEFAULT '1' COMMENT 'Admin who created the subject',
  `description` text,
  `status` enum('active','inactive','archived') DEFAULT 'active',
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  `hours_per_week` int GENERATED ALWAYS AS (if(((`is_laboratory` = 1) or (`subject_category` <> _utf8mb4'academic')),0,if((`credits` >= 4),6,5))) VIRTUAL,
  `lab_hours_per_week` int GENERATED ALWAYS AS (if((`is_laboratory` = 1),3,0)) VIRTUAL,
  `programme` enum('UG','PG') NOT NULL DEFAULT 'UG',
  `branch_department_id` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `department_id` (`department_id`),
  KEY `class_id` (`class_id`),
  KEY `created_by` (`created_by`),
  CONSTRAINT `subjects_ibfk_1` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `subjects_ibfk_2` FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=408 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `support_staff`
--

DROP TABLE IF EXISTS `support_staff`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `support_staff` (
  `id` int NOT NULL AUTO_INCREMENT,
  `faculty_id` int DEFAULT NULL,
  `staff_code` varchar(50) DEFAULT NULL,
  `name` varchar(100) NOT NULL,
  `category` varchar(30) NOT NULL,
  `designation` varchar(100) DEFAULT NULL,
  `department` varchar(50) DEFAULT NULL,
  `gender` varchar(10) DEFAULT NULL,
  `phone` varchar(10) DEFAULT NULL,
  `alternate_phone` varchar(10) DEFAULT NULL,
  `email` varchar(150) DEFAULT NULL,
  `qualification` varchar(255) DEFAULT NULL,
  `date_of_birth` date DEFAULT NULL,
  `blood_group` varchar(10) DEFAULT NULL,
  `father_name` varchar(100) DEFAULT NULL,
  `address` text,
  `status` enum('active','inactive') NOT NULL DEFAULT 'active',
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=72 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `system_settings`
--

DROP TABLE IF EXISTS `system_settings`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `system_settings` (
  `key` varchar(80) NOT NULL,
  `value` json DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `timetable`
--

DROP TABLE IF EXISTS `timetable`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `timetable` (
  `id` int NOT NULL AUTO_INCREMENT,
  `facultyId` varchar(50) NOT NULL,
  `facultyName` varchar(100) NOT NULL,
  `department` varchar(100) NOT NULL,
  `year` int NOT NULL,
  `section` varchar(10) NOT NULL,
  `day` enum('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday') NOT NULL,
  `hour` int NOT NULL,
  `subject` varchar(100) NOT NULL,
  `academicYear` varchar(20) NOT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_faculty_day_hour` (`facultyId`,`day`,`hour`),
  KEY `idx_facultyId` (`facultyId`),
  KEY `idx_department` (`department`),
  KEY `idx_academicYear` (`academicYear`),
  KEY `idx_dept_year_section` (`department`,`year`,`section`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `timetable_alterations`
--

DROP TABLE IF EXISTS `timetable_alterations`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `timetable_alterations` (
  `id` int NOT NULL AUTO_INCREMENT,
  `department_id` int NOT NULL,
  `semester` int NOT NULL,
  `day` enum('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday') DEFAULT NULL,
  `hour` int DEFAULT NULL,
  `section` varchar(10) DEFAULT NULL,
  `subject` varchar(100) DEFAULT NULL,
  `year` int DEFAULT NULL,
  `slot_id` int NOT NULL,
  `old_faculty_id` int NOT NULL,
  `new_faculty_id` int NOT NULL,
  `reason` text NOT NULL,
  `proposed_date` datetime DEFAULT NULL,
  `requested_by` int NOT NULL,
  `status` enum('pending','approved','rejected') DEFAULT 'pending',
  `approved_by` int DEFAULT NULL,
  `rejection_reason` text,
  `approval_date` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `department_id` (`department_id`),
  KEY `old_faculty_id` (`old_faculty_id`),
  KEY `new_faculty_id` (`new_faculty_id`),
  KEY `requested_by` (`requested_by`),
  KEY `approved_by` (`approved_by`),
  CONSTRAINT `timetable_alterations_ibfk_1` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_alterations_ibfk_2` FOREIGN KEY (`old_faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_alterations_ibfk_3` FOREIGN KEY (`new_faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_alterations_ibfk_4` FOREIGN KEY (`requested_by`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_alterations_ibfk_5` FOREIGN KEY (`approved_by`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `timetable_details`
--

DROP TABLE IF EXISTS `timetable_details`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `timetable_details` (
  `id` int NOT NULL AUTO_INCREMENT,
  `timetable_id` int NOT NULL,
  `class_id` int NOT NULL,
  `day_of_week` enum('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday') NOT NULL,
  `period_number` int NOT NULL,
  `subject_id` int DEFAULT NULL,
  `faculty_id` int DEFAULT NULL,
  `room_number` varchar(50) DEFAULT NULL,
  `period_type` enum('lecture','practical','tutorial','break','lunch') DEFAULT 'lecture',
  `is_break` tinyint(1) DEFAULT '0',
  `status` enum('active','cancelled','pending') DEFAULT 'active',
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `timetable_id` (`timetable_id`),
  KEY `class_id` (`class_id`),
  KEY `subject_id` (`subject_id`),
  KEY `faculty_id` (`faculty_id`),
  CONSTRAINT `timetable_details_ibfk_1` FOREIGN KEY (`timetable_id`) REFERENCES `timetable_master` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_details_ibfk_2` FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_details_ibfk_3` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_details_ibfk_4` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `timetable_master`
--

DROP TABLE IF EXISTS `timetable_master`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `timetable_master` (
  `id` int NOT NULL AUTO_INCREMENT,
  `class_id` int NOT NULL COMMENT 'FK -> classes.id',
  `department_id` int NOT NULL COMMENT 'FK -> departments.id',
  `academic_year` varchar(20) NOT NULL COMMENT 'e.g. 2025-2026',
  `semester` int NOT NULL COMMENT '1-8',
  `semester_type` enum('odd','even') NOT NULL COMMENT 'odd or even',
  `batch` varchar(20) NOT NULL COMMENT 'e.g. 2023-2027',
  `room_no` varchar(50) DEFAULT NULL COMMENT 'e.g. CR-15',
  `effective_from` datetime NOT NULL COMMENT 'DATE when this timetable is effective',
  `revision_no` varchar(50) DEFAULT NULL COMMENT 'e.g. 05.01.2026/01',
  `status` enum('draft','pending_approval','active','inactive') DEFAULT 'draft' COMMENT 'draft on create, pending_approval for approval, active after activation, inactive when deactivated',
  `class_coordinator_id` int DEFAULT NULL COMMENT 'FK -> faculty_profiles.faculty_id (class coordinator)',
  `asst_coordinator_id` int DEFAULT NULL COMMENT 'FK -> faculty_profiles.faculty_id (assistant coordinator)',
  `timetable_incharge_id` int DEFAULT NULL COMMENT 'FK -> faculty_profiles.faculty_id (is_timetable_incharge=1)',
  `hod_id` int DEFAULT NULL COMMENT 'FK -> faculty_profiles.faculty_id (head of department)',
  `created_by` int NOT NULL COMMENT 'FK -> faculty_profiles.faculty_id (department-admin)',
  `break_period_ids` json DEFAULT NULL COMMENT 'Array of period_slot_ids that are configured as breaks for this timetable',
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  `active_key` varchar(64) GENERATED ALWAYS AS (if((`status` = _utf8mb4'active'),concat(`class_id`,_utf8mb4'|',`academic_year`,_utf8mb4'|',`semester`),NULL)) VIRTUAL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_one_active_timetable` (`active_key`),
  KEY `department_id` (`department_id`),
  KEY `class_coordinator_id` (`class_coordinator_id`),
  KEY `asst_coordinator_id` (`asst_coordinator_id`),
  KEY `timetable_incharge_id` (`timetable_incharge_id`),
  KEY `hod_id` (`hod_id`),
  KEY `created_by` (`created_by`),
  KEY `idx_timetable_class` (`class_id`,`academic_year`,`semester`),
  CONSTRAINT `timetable_master_ibfk_1` FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_master_ibfk_2` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_master_ibfk_3` FOREIGN KEY (`class_coordinator_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `timetable_master_ibfk_4` FOREIGN KEY (`asst_coordinator_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `timetable_master_ibfk_5` FOREIGN KEY (`timetable_incharge_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `timetable_master_ibfk_6` FOREIGN KEY (`hod_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `timetable_master_ibfk_7` FOREIGN KEY (`created_by`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=254 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `timetable_master_slots`
--

DROP TABLE IF EXISTS `timetable_master_slots`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `timetable_master_slots` (
  `id` int NOT NULL AUTO_INCREMENT,
  `master_id` int NOT NULL COMMENT 'FK -> timetable_master.id',
  `day` enum('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday') NOT NULL,
  `period_slot_id` int NOT NULL COMMENT 'FK -> period_slots.id (1=I, 2=II, 4=III, 6=IV, 7=V, 9=VI, 10=VII; Skip 3,5,8 breaks)',
  `subject_id` int DEFAULT NULL COMMENT 'FK -> subjects.id',
  `faculty_id` int DEFAULT NULL COMMENT 'FK -> faculty_profiles.faculty_id',
  `session_type` enum('theory','lab','tutorial','activity','project','free','break') DEFAULT 'theory',
  `is_lab_session` tinyint(1) DEFAULT '0' COMMENT '1 = this is a double-period lab',
  `lab_pair_slot_id` int DEFAULT NULL COMMENT 'FK -> timetable_master_slots.id (the paired lab slot)',
  `lab_group` enum('A','B','C','D') DEFAULT NULL COMMENT 'Lab group: A, B, C, D etc.',
  `room` varchar(50) DEFAULT NULL COMMENT 'Override room for this slot (NULL = use master room_no)',
  `notes` varchar(255) DEFAULT NULL COMMENT 'Short label e.g. YOGA, DM, APP LAB',
  `start_time` time DEFAULT NULL COMMENT 'Custom start time for this slot (overrides period_slot start_time)',
  `end_time` time DEFAULT NULL COMMENT 'Custom end time for this slot (overrides period_slot end_time)',
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_master_slot_group` (`master_id`,`day`,`period_slot_id`,`lab_group`),
  KEY `period_slot_id` (`period_slot_id`),
  KEY `subject_id` (`subject_id`),
  KEY `faculty_id` (`faculty_id`),
  CONSTRAINT `timetable_master_slots_ibfk_1` FOREIGN KEY (`master_id`) REFERENCES `timetable_master` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `timetable_master_slots_ibfk_2` FOREIGN KEY (`period_slot_id`) REFERENCES `period_slots` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_master_slots_ibfk_3` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `timetable_master_slots_ibfk_4` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=3387 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `timetable_notifications`
--

DROP TABLE IF EXISTS `timetable_notifications`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `timetable_notifications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `slot_assignment_id` int NOT NULL,
  `faculty_id` int NOT NULL,
  `requested_by` int NOT NULL,
  `subject_code` varchar(20) NOT NULL,
  `subject_name` varchar(255) NOT NULL,
  `class_id` int NOT NULL,
  `status` enum('pending','accepted','rejected') DEFAULT 'pending',
  `response_date` datetime DEFAULT NULL,
  `rejection_reason` text,
  `is_read` tinyint(1) DEFAULT '0',
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  `subject_id` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `slot_assignment_id` (`slot_assignment_id`),
  KEY `faculty_id` (`faculty_id`),
  KEY `requested_by` (`requested_by`),
  KEY `class_id` (`class_id`),
  KEY `subject_id` (`subject_id`),
  CONSTRAINT `timetable_notifications_ibfk_1` FOREIGN KEY (`slot_assignment_id`) REFERENCES `timetable_slot_assignments` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_notifications_ibfk_2` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_notifications_ibfk_3` FOREIGN KEY (`requested_by`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_notifications_ibfk_4` FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_notifications_ibfk_5` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `timetable_overlay`
--

DROP TABLE IF EXISTS `timetable_overlay`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `timetable_overlay` (
  `id` int NOT NULL AUTO_INCREMENT,
  `master_id` int NOT NULL COMMENT 'FK -> timetable_master.id',
  `overlay_date` datetime NOT NULL COMMENT 'The specific date of the affected period',
  `period_slot_id` int NOT NULL COMMENT 'FK -> period_slots.id',
  `class_id` int DEFAULT NULL COMMENT 'FK -> classes.id',
  `department_id` int DEFAULT NULL COMMENT 'FK -> departments.id',
  `original_faculty_id` int NOT NULL COMMENT 'Absent faculty - FK -> faculty_profiles.faculty_id',
  `substitute_faculty_id` int NOT NULL COMMENT 'Accepted substitute - FK -> faculty_profiles.faculty_id',
  `original_subject_id` int DEFAULT NULL COMMENT 'Subject being substituted - FK -> subjects.id',
  `substitute_subject_id` int DEFAULT NULL COMMENT 'Same as original unless class is different',
  `reason` text COMMENT 'Leave: [leave_type_code] — [reason text]',
  `leave_request_id` int DEFAULT NULL COMMENT 'FK -> leave_requests.id',
  `created_by` int NOT NULL COMMENT 'Timetable-incharge faculty_id',
  `status` enum('active','cancelled') DEFAULT 'active',
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_overlay_date_slot` (`master_id`,`overlay_date`,`period_slot_id`),
  KEY `period_slot_id` (`period_slot_id`),
  KEY `original_faculty_id` (`original_faculty_id`),
  KEY `substitute_faculty_id` (`substitute_faculty_id`),
  KEY `original_subject_id` (`original_subject_id`),
  KEY `substitute_subject_id` (`substitute_subject_id`),
  KEY `leave_request_id` (`leave_request_id`),
  CONSTRAINT `timetable_overlay_ibfk_1` FOREIGN KEY (`master_id`) REFERENCES `timetable_master` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `timetable_overlay_ibfk_3` FOREIGN KEY (`original_faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_overlay_ibfk_4` FOREIGN KEY (`substitute_faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_overlay_ibfk_5` FOREIGN KEY (`original_subject_id`) REFERENCES `subjects` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `timetable_overlay_ibfk_6` FOREIGN KEY (`substitute_subject_id`) REFERENCES `subjects` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `timetable_overlay_ibfk_7` FOREIGN KEY (`leave_request_id`) REFERENCES `leaves` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `timetable_overlay_period` FOREIGN KEY (`period_slot_id`) REFERENCES `period_slots` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=15 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `timetable_periods`
--

DROP TABLE IF EXISTS `timetable_periods`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `timetable_periods` (
  `id` int NOT NULL AUTO_INCREMENT,
  `timetable_master_id` int NOT NULL,
  `day` enum('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday') NOT NULL,
  `period_number` int NOT NULL COMMENT 'Period number (1-7)',
  `start_time` time DEFAULT NULL,
  `end_time` time DEFAULT NULL,
  `is_break` tinyint(1) DEFAULT '0',
  `break_type` enum('short','lunch') DEFAULT NULL,
  `faculty_college_code` varchar(50) DEFAULT NULL,
  `subject_code` varchar(50) DEFAULT NULL,
  `year` enum('1st','2nd','3rd','4th') DEFAULT NULL,
  `section` varchar(10) DEFAULT NULL,
  `room_id` int DEFAULT NULL,
  `lab_id` int DEFAULT NULL,
  `is_lab_session` tinyint(1) DEFAULT '0',
  `session_type` enum('theory','lab','tutorial') DEFAULT 'theory',
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `timetable_master_id` (`timetable_master_id`),
  KEY `room_id` (`room_id`),
  KEY `lab_id` (`lab_id`),
  CONSTRAINT `timetable_periods_ibfk_1` FOREIGN KEY (`timetable_master_id`) REFERENCES `timetable_master` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_periods_ibfk_2` FOREIGN KEY (`room_id`) REFERENCES `rooms` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `timetable_periods_ibfk_3` FOREIGN KEY (`lab_id`) REFERENCES `labs` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `timetable_slot_assignments`
--

DROP TABLE IF EXISTS `timetable_slot_assignments`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `timetable_slot_assignments` (
  `id` int NOT NULL AUTO_INCREMENT,
  `timetable_id` int NOT NULL,
  `class_id` int NOT NULL,
  `subject_code` varchar(20) NOT NULL,
  `subject_name` varchar(255) NOT NULL,
  `faculty_id` int NOT NULL,
  `assigned_by` int NOT NULL,
  `day_of_week` enum('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday') NOT NULL,
  `year` enum('1st','2nd','3rd','4th') NOT NULL,
  `start_time` time NOT NULL,
  `end_time` time NOT NULL,
  `room_number` varchar(50) DEFAULT NULL,
  `status` enum('active','inactive','pending_approval') DEFAULT 'pending_approval',
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `timetable_id` (`timetable_id`),
  KEY `class_id` (`class_id`),
  KEY `faculty_id` (`faculty_id`),
  KEY `assigned_by` (`assigned_by`),
  CONSTRAINT `timetable_slot_assignments_ibfk_1` FOREIGN KEY (`timetable_id`) REFERENCES `timetables` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_slot_assignments_ibfk_2` FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_slot_assignments_ibfk_3` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_slot_assignments_ibfk_4` FOREIGN KEY (`assigned_by`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `timetable_slots`
--

DROP TABLE IF EXISTS `timetable_slots`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `timetable_slots` (
  `id` int NOT NULL AUTO_INCREMENT,
  `timetable_id` int NOT NULL,
  `day` enum('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday') NOT NULL,
  `period_number` int NOT NULL,
  `start_time` time NOT NULL,
  `end_time` time NOT NULL,
  `subject_id` int DEFAULT NULL,
  `faculty_id` int DEFAULT NULL,
  `class_id` int DEFAULT NULL,
  `room` varchar(50) DEFAULT NULL,
  `type` enum('lecture','lab','tutorial') DEFAULT 'lecture',
  `status` enum('active','cancelled') DEFAULT 'active',
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `timetable_id` (`timetable_id`),
  KEY `subject_id` (`subject_id`),
  KEY `faculty_id` (`faculty_id`),
  KEY `class_id` (`class_id`),
  CONSTRAINT `timetable_slots_ibfk_1` FOREIGN KEY (`timetable_id`) REFERENCES `timetables` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `timetable_slots_ibfk_2` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `timetable_slots_ibfk_3` FOREIGN KEY (`faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `timetable_slots_ibfk_4` FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `timetable_staff_alterations`
--

DROP TABLE IF EXISTS `timetable_staff_alterations`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `timetable_staff_alterations` (
  `id` int NOT NULL AUTO_INCREMENT,
  `timetable_id` int NOT NULL,
  `timetable_detail_id` int NOT NULL,
  `original_faculty_id` int NOT NULL,
  `alternative_faculty_id` int NOT NULL,
  `reason` text NOT NULL,
  `requested_by` int NOT NULL,
  `status` enum('pending','accepted','rejected') DEFAULT 'pending',
  `alternative_response` text,
  `accepted_at` datetime DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `timetable_id` (`timetable_id`),
  KEY `timetable_detail_id` (`timetable_detail_id`),
  KEY `original_faculty_id` (`original_faculty_id`),
  KEY `alternative_faculty_id` (`alternative_faculty_id`),
  KEY `requested_by` (`requested_by`),
  CONSTRAINT `timetable_staff_alterations_ibfk_1` FOREIGN KEY (`timetable_id`) REFERENCES `timetable_master` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_staff_alterations_ibfk_2` FOREIGN KEY (`timetable_detail_id`) REFERENCES `timetable_details` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_staff_alterations_ibfk_3` FOREIGN KEY (`original_faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE,
  CONSTRAINT `timetable_staff_alterations_ibfk_4` FOREIGN KEY (`alternative_faculty_id`) REFERENCES `faculty_profiles` (`faculty_id`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `timetables`
--

DROP TABLE IF EXISTS `timetables`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `timetables` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `academic_year` varchar(20) NOT NULL,
  `semester` enum('odd','even') NOT NULL,
  `year` varchar(10) DEFAULT NULL,
  `department_id` int DEFAULT NULL,
  `class_id` int DEFAULT NULL,
  `status` enum('draft','active','inactive') DEFAULT 'draft',
  `created_by` int DEFAULT NULL,
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `department_id` (`department_id`),
  KEY `class_id` (`class_id`),
  KEY `created_by` (`created_by`),
  CONSTRAINT `timetables_ibfk_1` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `timetables_ibfk_2` FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `users`
--

DROP TABLE IF EXISTS `users`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `users` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `email` varchar(150) NOT NULL,
  `password` varchar(255) NOT NULL,
  `role_id` int NOT NULL,
  `phone` varchar(20) DEFAULT NULL,
  `isActive` tinyint(1) DEFAULT '1',
  `avatar` varchar(255) DEFAULT NULL,
  `department_id` int DEFAULT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  `designation` varchar(100) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `email` (`email`),
  KEY `role_id` (`role_id`),
  KEY `department_id` (`department_id`),
  CONSTRAINT `users_ibfk_1` FOREIGN KEY (`role_id`) REFERENCES `roles` (`role_id`) ON UPDATE CASCADE,
  CONSTRAINT `users_ibfk_2` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=112 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Temporary view structure for view `v_faculty_timetable`
--

DROP TABLE IF EXISTS `v_faculty_timetable`;
/*!50001 DROP VIEW IF EXISTS `v_faculty_timetable`*/;
SET @saved_cs_client     = @@character_set_client;
/*!50503 SET character_set_client = utf8mb4 */;
/*!50001 CREATE VIEW `v_faculty_timetable` AS SELECT 
 1 AS `faculty_id`,
 1 AS `class_name`,
 1 AS `semester`,
 1 AS `subject_code`,
 1 AS `subject_name`,
 1 AS `session_type`,
 1 AS `batch`*/;
SET character_set_client = @saved_cs_client;

--
-- Table structure for table `year_break_timings`
--

DROP TABLE IF EXISTS `year_break_timings`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `year_break_timings` (
  `id` int NOT NULL AUTO_INCREMENT,
  `department_id` int NOT NULL,
  `year_group` enum('year_1','year_2','year_3_4') DEFAULT NULL COMMENT 'Year grouping: year_1, year_2, or year_3_4 (shared)',
  `year` enum('1st','2nd','3rd','4th') DEFAULT NULL COMMENT 'Backward compatibility - use year_group instead',
  `break_number` int DEFAULT NULL COMMENT 'Break sequence number (1, 2, 3...)',
  `break_name` varchar(100) NOT NULL,
  `break_type` enum('short','lunch') DEFAULT NULL,
  `period_after` int DEFAULT NULL COMMENT 'Which period this break follows',
  `start_time` time NOT NULL,
  `end_time` time NOT NULL,
  `duration_minutes` int NOT NULL,
  `createdAt` datetime NOT NULL,
  `updatedAt` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `department_id` (`department_id`),
  CONSTRAINT `year_break_timings_ibfk_1` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping routines for database 'ns_erp_deploy'
--

--
-- Final view structure for view `v_faculty_timetable`
--

/*!50001 DROP VIEW IF EXISTS `v_faculty_timetable`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_unicode_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013  SQL SECURITY DEFINER */
/*!50001 VIEW `v_faculty_timetable` AS select `s`.`faculty_id` AS `faculty_id`,`c`.`name` AS `class_name`,`m`.`semester` AS `semester`,`sub`.`subject_code` AS `subject_code`,`sub`.`subject_name` AS `subject_name`,if((`s`.`session_type` = 'theory'),'lecture',`s`.`session_type`) AS `session_type`,`m`.`batch` AS `batch` from (((`timetable_master_slots` `s` join `timetable_master` `m` on(((`m`.`id` = `s`.`master_id`) and (`m`.`status` = 'active')))) join `classes` `c` on((`c`.`id` = `m`.`class_id`))) join `subjects` `sub` on((`sub`.`id` = `s`.`subject_id`))) */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed
