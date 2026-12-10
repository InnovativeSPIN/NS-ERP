#!/usr/bin/env node

/**
 * Faculty Academics Module - Verification Checklist
 * Ensures all endpoints exist and are properly configured
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

function check(condition, message) {
  if (condition) {
    console.log(`${colors.green}✓${colors.reset} ${message}`);
    return true;
  } else {
    console.log(`${colors.red}✗${colors.reset} ${message}`);
    return false;
  }
}

function section(title) {
  console.log(`\n${colors.cyan}${title}${colors.reset}`);
  console.log('─'.repeat(60));
}

async function verifyFacultyAcademicsModule() {
  let passed = 0;
  let failed = 0;

  section('Faculty Academics Module Verification');

  // Check controller file exists and has proper imports
  const controllerPath = path.join(__dirname, '..', 'controllers', 'faculty', 'academics.controller.js');
  const controllerExists = fs.existsSync(controllerPath);
  if (check(controllerExists, 'Faculty academics controller exists')) passed++; else failed++;

  if (controllerExists) {
    const content = fs.readFileSync(controllerPath, 'utf8');
    
    // Check imports are at top of file
    const hasTopImports = content.includes("import asyncHandler from '../../middleware/async.js'") &&
                         content.includes("import { models } from '../../models/index.js'") &&
                         content.includes("import fs from 'fs'") &&
                         content.includes("import path from 'path'") &&
                         content.includes("import crypto from 'crypto'");
    
    if (check(hasTopImports, 'All imports at top of controller file')) passed++; else failed++;

    // Check no inline imports after function definitions
    const hasInlineImports = content.includes('import fs from') && 
                            content.indexOf('import fs from') > content.indexOf('export const uploadCourseFile');
    if (check(!hasInlineImports, 'No inline imports after function definitions')) passed++; else failed++;

    // Check model destructuring includes CourseFile and CourseFileNotification
    const hasCourseFIleDestructuring = content.includes('CourseFile') && 
                                       content.includes('CourseFileNotification');
    if (check(hasCourseFIleDestructuring, 'CourseFile models properly destructured')) passed++; else failed++;

    // Check required functions exist
    const requiredFunctions = [
      'getMyAssignedSubjects',
      'getMyAssignedClasses',
      'getCourseLessonPlans',
      'createCourseLessonPlan',
      'createCourseLessonPlanBulk',
      'getPendingCourseLessonPlans',
      'getCourseLessonPlanProgress',
      'uploadCourseFile',
      'uploadCoursePlan',
      'downloadCoursePlanTemplate',
      'downloadCoursePlanCsvTemplate',
      'getFacultyCourseFiles',
      'downloadCourseFile',
      'recordCoverageTracking',
      'getTodaySchedule'
    ];

    requiredFunctions.forEach(fn => {
      if (check(content.includes(`export const ${fn}`), `Function '${fn}' exported`)) passed++; else failed++;
    });
  }

  // Check routes file
  section('Faculty Routes Verification');
  const routesPath = path.join(__dirname, '..', 'routes', 'faculty', 'academics.routes.js');
  const routesExists = fs.existsSync(routesPath);
  if (check(routesExists, 'Faculty academics routes exist')) passed++; else failed++;

  if (routesExists) {
    const routesContent = fs.readFileSync(routesPath, 'utf8');
    
    const requiredRoutes = [
      '/my-subjects',
      '/my-classes',
      '/today-schedule',
      '/course-plans',
      '/course-plans/bulk',
      '/course-plans/pending',
      '/course-plans/progress',
      '/course-files/upload',
      '/course-plans/upload',
      '/course-files',
      '/course-files/:id/download'
    ];

    requiredRoutes.forEach(route => {
      if (check(routesContent.includes(route), `Route '${route}' configured`)) passed++; else failed++;
    });
  }

  // Check department-admin controller
  section('Department Admin Approvals Verification');
  const deptAdminPath = path.join(__dirname, '..', 'controllers', 'department-admin', 'academics.controller.js');
  const deptAdminExists = fs.existsSync(deptAdminPath);
  if (check(deptAdminExists, 'Department admin academics controller exists')) passed++; else failed++;

  if (deptAdminExists) {
    const content = fs.readFileSync(deptAdminPath, 'utf8');
    
    const approvalFunctions = [
      'getPendingCourseLessonPlanApprovals',
      'approveCourseLessonPlan',
      'rejectCourseLessonPlan',
      'getPendingCourseFileApprovals',
      'getCourseFileApprovalDetails',
      'approveCourseFile',
      'rejectCourseFile',
      'requestCourseFileRevision',
      'getApprovalStatistics'
    ];

    approvalFunctions.forEach(fn => {
      if (check(content.includes(`export const ${fn}`), `Function '${fn}' exported`)) passed++; else failed++;
    });
  }

  // Check middleware
  section('Middleware Verification');
  const courseFileMidPath = path.join(__dirname, '..', 'middleware', 'course-file-upload.js');
  const coursePlanMidPath = path.join(__dirname, '..', 'middleware', 'course-plan-upload.js');
  
  if (check(fs.existsSync(courseFileMidPath), 'Course file upload middleware exists')) passed++; else failed++;
  if (check(fs.existsSync(coursePlanMidPath), 'Course plan upload middleware exists')) passed++; else failed++;

  // Check models
  section('Model Files Verification');
  const requiredModels = ['CourseFile.model.js', 'CourseFileNotification.model.js', 'CourseLessonPlan.model.js'];
  
  requiredModels.forEach(model => {
    const modelPath = path.join(__dirname, '..', 'models', model);
    if (check(fs.existsSync(modelPath), `Model '${model}' exists`)) passed++; else failed++;
  });

  // Summary
  section('Verification Summary');
  console.log(`\n${colors.green}Passed: ${passed}${colors.reset}`);
  console.log(`${colors.red}Failed: ${failed}${colors.reset}`);
  console.log(`Total: ${passed + failed}\n`);

  if (failed === 0) {
    console.log(`${colors.green}✓ All checks passed! Faculty Academics module is properly configured.${colors.reset}\n`);
    process.exit(0);
  } else {
    console.log(`${colors.red}✗ Some checks failed. Please review the issues above.${colors.reset}\n`);
    process.exit(1);
  }
}

verifyFacultyAcademicsModule().catch(err => {
  console.error(`${colors.red}Error: ${err.message}${colors.reset}`);
  process.exit(1);
});
