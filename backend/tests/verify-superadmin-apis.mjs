#!/usr/bin/env node

import fetch from 'node-fetch';
import chalk from 'chalk';

const API_BASE = 'http://localhost:5000/api/v1';
const TEST_TOKEN = process.env.TEST_TOKEN || '';

const results = {
  passed: [],
  failed: []
};

const log = {
  section: (title) => console.log(chalk.cyan.bold(`\n>>> ${title}`)),
  pass: (msg) => {
    console.log(chalk.green(`✓ ${msg}`));
    results.passed.push(msg);
  },
  fail: (msg, err = '') => {
    console.log(chalk.red(`✗ ${msg}`));
    if (err) console.log(chalk.gray(`  Error: ${err}`));
    results.failed.push({msg, err});
  },
  info: (msg) => console.log(chalk.blue(`ℹ ${msg}`)),
  test: (msg) => console.log(chalk.yellow(`  Testing: ${msg}`))
};

const headers = {
  'Content-Type': 'application/json',
  ...(TEST_TOKEN ? { 'Authorization': `Bearer ${TEST_TOKEN}` } : {})
};

async function testEndpoint(method, path, data = null, description = '') {
  try {
    const options = {
      method,
      headers
    };
    if (data && (method === 'POST' || method === 'PUT')) {
      options.body = JSON.stringify(data);
    }
    
    const url = API_BASE + path;
    const res = await fetch(url, options);
    const json = await res.json();
    
    if (res.ok && json.success) {
      log.pass(`${description || `${method} ${path}`}`);
      return json.data;
    } else {
      log.fail(`${description || `${method} ${path}`}`, json.message || `Status: ${res.status}`);
      return null;
    }
  } catch (err) {
    log.fail(`${description || `${method} ${path}`}`, err.message);
    return null;
  }
}

async function runTests() {
  log.section('SUPERADMIN STUDENT & FACULTY API VERIFICATION');
  log.info(`Using token: ${TEST_TOKEN ? 'PROVIDED' : 'NOT PROVIDED'}`);
  log.info(`Base URL: ${API_BASE}`);

  // Test Students APIs
  log.section('STUDENT APIS');
  
  log.test('Get all students');
  const students = await testEndpoint('GET', '/students?limit=10', null, 'GET /students - List all students');
  
  if (students && students.length > 0) {
    const studentId = students[0].id;
    
    log.test('Get single student');
    await testEndpoint('GET', `/students/${studentId}`, null, `GET /students/${studentId} - Get single student`);
    
    log.test('Update student');
    const updateData = {
      firstName: 'TestFirst',
      lastName: 'TestLast',
      email: students[0].email,
      phone: students[0].phone || '9876543210',
      gender: 'male'
    };
    await testEndpoint('PUT', `/students/${studentId}`, updateData, `PUT /students/${studentId} - Update student details`);
    
    log.test('Get student after update');
    await testEndpoint('GET', `/students/${studentId}`, null, `GET /students/${studentId} - Verify update`);
  } else {
    log.fail('No students found to test update');
  }

  log.test('Filter students by department');
  await testEndpoint('GET', '/students?department=1&limit=5', null, 'GET /students?department=1 - Filter by department');

  log.test('Filter students by year');
  await testEndpoint('GET', '/students?studyYear=1&limit=5', null, 'GET /students?studyYear=1 - Filter by year');

  log.test('Filter students by batch');
  await testEndpoint('GET', '/students?batch=2023-2027&limit=5', null, 'GET /students?batch=2023-2027 - Filter by batch');

  // Test Faculty APIs
  log.section('FACULTY APIS');
  
  log.test('Get all faculty');
  const faculty = await testEndpoint('GET', '/faculty?limit=10', null, 'GET /faculty - List all faculty');
  
  if (faculty && faculty.length > 0) {
    const facultyId = faculty[0].faculty_id;
    
    log.test('Get single faculty');
    await testEndpoint('GET', `/faculty/${facultyId}`, null, `GET /faculty/${facultyId} - Get single faculty`);
    
    log.test('Update faculty');
    const updateData = {
      Name: 'Test Faculty Name',
      email: faculty[0].email,
      phone_number: faculty[0].phone_number || '9876543210',
      designation: faculty[0].designation || 'Assistant Professor'
    };
    await testEndpoint('PUT', `/faculty/${facultyId}`, updateData, `PUT /faculty/${facultyId} - Update faculty details`);
    
    log.test('Get faculty after update');
    await testEndpoint('GET', `/faculty/${facultyId}`, null, `GET /faculty/${facultyId} - Verify update`);
  } else {
    log.fail('No faculty found to test update');
  }

  log.test('Filter faculty by department');
  await testEndpoint('GET', '/faculty?department=1&limit=5', null, 'GET /faculty?department=1 - Filter by department');

  log.test('Filter faculty by designation');
  await testEndpoint('GET', '/faculty?designation=Professor&limit=5', null, 'GET /faculty?designation=Professor - Filter by designation');

  log.test('Search faculty by name');
  await testEndpoint('GET', '/faculty?search=test&limit=5', null, 'GET /faculty?search=test - Search by name');

  // Test Department APIs
  log.section('DEPARTMENT APIS');
  
  log.test('Get all departments');
  const departments = await testEndpoint('GET', '/departments', null, 'GET /departments - List all departments');

  // Test Class APIs
  log.section('CLASS APIS');
  
  log.test('Get all classes');
  const classes = await testEndpoint('GET', '/classes', null, 'GET /classes - List all classes');

  // Summary
  log.section('TEST SUMMARY');
  console.log(chalk.green.bold(`\nPassed: ${results.passed.length}`));
  console.log(chalk.red.bold(`Failed: ${results.failed.length}`));
  
  if (results.failed.length > 0) {
    console.log(chalk.red.bold('\nFailed Tests:'));
    results.failed.forEach(f => {
      console.log(chalk.red(`  - ${f.msg}`));
      if (f.err) console.log(chalk.gray(`    ${f.err}`));
    });
  }

  console.log('\n' + '='.repeat(60));
  const passRate = ((results.passed.length / (results.passed.length + results.failed.length)) * 100).toFixed(2);
  console.log(chalk.cyan(`Success Rate: ${passRate}%`));
  console.log('='.repeat(60) + '\n');

  process.exit(results.failed.length > 0 ? 1 : 0);
}

runTests().catch(err => {
  console.error(chalk.red('Fatal error:', err));
  process.exit(1);
});
