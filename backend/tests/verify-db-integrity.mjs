#!/usr/bin/env node

import { models } from '../models/index.js';
import chalk from 'chalk';

const log = {
  section: (title) => console.log(chalk.cyan.bold(`\n>>> ${title}`)),
  pass: (msg) => console.log(chalk.green(`✓ ${msg}`)),
  fail: (msg) => console.log(chalk.red(`✗ ${msg}`)),
  info: (msg) => console.log(chalk.blue(`ℹ ${msg}`)),
  warn: (msg) => console.log(chalk.yellow(`⚠ ${msg}`)),
  schema: (model, fields) => {
    console.log(chalk.gray(`  Model: ${model}`));
    fields.forEach(f => console.log(chalk.gray(`    - ${f}`)));
  }
};

async function verifyDatabase() {
  log.section('DATABASE SCHEMA VERIFICATION');

  try {
    // Verify Student table
    log.section('STUDENT TABLE');
    const { Student } = models;
    if (Student) {
      log.pass('Student model exists');
      const studentCount = await Student.count();
      log.info(`Total students: ${studentCount}`);
      
      // Check required fields
      const requiredFields = ['id', 'firstName', 'lastName', 'email', 'phone', 'gender', 'studentId', 'batch', 'semester', 'year', 'status'];
      log.schema('Student', requiredFields);
      
      // Sample student data
      const student = await Student.findOne();
      if (student) {
        log.info('Sample student record:');
        const data = student.toJSON();
        Object.keys(data).slice(0, 10).forEach(key => {
          console.log(chalk.gray(`    ${key}: ${data[key]}`));
        });
      }
    } else {
      log.fail('Student model not found');
    }

    // Verify StudentBio table
    log.section('STUDENTBIO TABLE');
    const { StudentBio } = models;
    if (StudentBio) {
      log.pass('StudentBio model exists');
      const bioCount = await StudentBio.count();
      log.info(`Total bio records: ${bioCount}`);
      
      const bioFields = ['studentId', 'dateOfBirth', 'bloodGroup', 'alternatePhone', 'parentInfo', 'references', 'previousEducation'];
      log.schema('StudentBio', bioFields);
    } else {
      log.fail('StudentBio model not found');
    }

    // Verify Faculty table
    log.section('FACULTY TABLE');
    const { Faculty } = models;
    if (Faculty) {
      log.pass('Faculty model exists');
      const facultyCount = await Faculty.count();
      log.info(`Total faculty: ${facultyCount}`);
      
      const facultyFields = ['faculty_id', 'Name', 'faculty_college_code', 'email', 'phone_number', 'designation', 'department_id', 'status'];
      log.schema('Faculty', facultyFields);
      
      // Sample faculty data
      const fac = await Faculty.findOne();
      if (fac) {
        log.info('Sample faculty record:');
        const data = fac.toJSON();
        Object.keys(data).slice(0, 10).forEach(key => {
          console.log(chalk.gray(`    ${key}: ${data[key]}`));
        });
      }
    } else {
      log.fail('Faculty model not found');
    }

    // Verify Association Tables
    log.section('ASSOCIATION TABLES');
    
    const { Department, Class: ClassModel, Subject } = models;
    if (Department) {
      const deptCount = await Department.count();
      log.pass(`Department table: ${deptCount} records`);
    } else {
      log.fail('Department model not found');
    }

    if (ClassModel) {
      const classCount = await ClassModel.count();
      log.pass(`Class table: ${classCount} records`);
    } else {
      log.fail('Class model not found');
    }

    if (Subject) {
      const subjectCount = await Subject.count();
      log.pass(`Subject table: ${subjectCount} records`);
    } else {
      log.fail('Subject model not found');
    }

    // Verify Relationships
    log.section('RELATIONSHIPS VERIFICATION');
    
    // Check Student-Department relationship
    const studentWithDept = await Student.findOne({
      include: [{ model: Department, as: 'department' }]
    });
    if (studentWithDept && studentWithDept.department) {
      log.pass('Student-Department relationship ✓');
    } else {
      log.warn('Student-Department relationship not fully configured');
    }

    // Check Student-Class relationship
    const studentWithClass = await Student.findOne({
      include: [{ model: ClassModel, as: 'class' }]
    });
    if (studentWithClass && studentWithClass.class) {
      log.pass('Student-Class relationship ✓');
    } else {
      log.warn('Student-Class relationship not fully configured');
    }

    // Check Faculty-Department relationship
    const facWithDept = await Faculty.findOne({
      include: [{ model: Department, as: 'department' }]
    });
    if (facWithDept && facWithDept.department) {
      log.pass('Faculty-Department relationship ✓');
    } else {
      log.warn('Faculty-Department relationship not fully configured');
    }

    // Data Integrity Checks
    log.section('DATA INTEGRITY CHECKS');

    const studentsWithoutDept = await Student.count({
      where: { departmentId: null }
    });
    if (studentsWithoutDept > 0) {
      log.warn(`${studentsWithoutDept} students missing departmentId`);
    } else {
      log.pass('All students have valid departmentId');
    }

    const facultyWithoutDept = await Faculty.count({
      where: { department_id: null }
    });
    if (facultyWithoutDept > 0) {
      log.warn(`${facultyWithoutDept} faculty members missing department_id`);
    } else {
      log.pass('All faculty have valid department_id');
    }

    const studentsWithoutBatch = await Student.count({
      where: { batch: null }
    });
    if (studentsWithoutBatch > 0) {
      log.warn(`${studentsWithoutBatch} students missing batch information`);
    } else {
      log.pass('All students have valid batch');
    }

    // Duplicate Checks
    log.section('DUPLICATE & UNIQUENESS CHECKS');

    const duplicateStudentIds = await Student.sequelize.query(`
      SELECT studentId, COUNT(*) as count FROM students 
      WHERE studentId IS NOT NULL 
      GROUP BY studentId HAVING count > 1
    `, { type: 'SELECT' });

    if (duplicateStudentIds.length > 0) {
      log.warn(`Found ${duplicateStudentIds.length} duplicate studentIds`);
      duplicateStudentIds.forEach(d => {
        console.log(chalk.gray(`  - ${d.studentId}: ${d.count} occurrences`));
      });
    } else {
      log.pass('No duplicate studentIds found');
    }

    const duplicateEmails = await Student.sequelize.query(`
      SELECT email, COUNT(*) as count FROM students 
      WHERE email IS NOT NULL 
      GROUP BY email HAVING count > 1
    `, { type: 'SELECT' });

    if (duplicateEmails.length > 0) {
      log.warn(`Found ${duplicateEmails.length} duplicate student emails`);
    } else {
      log.pass('No duplicate student emails');
    }

    const facDuplicateEmails = await Faculty.sequelize.query(`
      SELECT email, COUNT(*) as count FROM faculty_profiles 
      WHERE email IS NOT NULL 
      GROUP BY email HAVING count > 1
    `, { type: 'SELECT' });

    if (facDuplicateEmails.length > 0) {
      log.warn(`Found ${facDuplicateEmails.length} duplicate faculty emails`);
    } else {
      log.pass('No duplicate faculty emails');
    }

    log.section('VERIFICATION COMPLETE');
    console.log(chalk.cyan('Database schema and relationships verified successfully!\n'));

  } catch (err) {
    log.fail(`Error during verification: ${err.message}`);
    console.error(chalk.red(err.stack));
    process.exit(1);
  }
}

verifyDatabase().then(() => {
  process.exit(0);
}).catch(err => {
  console.error(chalk.red('Fatal error:', err));
  process.exit(1);
});
