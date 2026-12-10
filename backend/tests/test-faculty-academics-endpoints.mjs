#!/usr/bin/env node

/**
 * Faculty Academics Module - API Endpoint Verification Script
 * This script tests all faculty academics endpoints to ensure they work correctly
 */

import fetch from 'node-fetch';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BASE_URL = 'http://localhost:8086/api/v1';
const TEST_TOKEN = process.env.TEST_TOKEN || 'your-test-token-here';

const ENDPOINTS = [
  // Faculty Academics Endpoints
  { method: 'GET', path: '/faculty/academics/my-subjects', name: 'Get My Assigned Subjects' },
  { method: 'GET', path: '/faculty/academics/my-classes', name: 'Get My Assigned Classes' },
  { method: 'GET', path: '/faculty/academics/today-schedule', name: 'Get Today Schedule' },
  { method: 'GET', path: '/faculty/academics/course-plans?subjectId=1&classId=1', name: 'Get Course Plans' },
  { method: 'POST', path: '/faculty/academics/course-plans', name: 'Create Course Plan', body: { subjectId: 1, classId: 1, topics: [] } },
  { method: 'POST', path: '/faculty/academics/course-plans/bulk', name: 'Create Course Plan Bulk', body: { subjectId: 1, classId: 1, topics: [] } },
  { method: 'GET', path: '/faculty/academics/course-plans/pending?subjectId=1&classId=1', name: 'Get Pending Course Plans' },
  { method: 'GET', path: '/faculty/academics/course-plans/progress?subjectId=1&classId=1', name: 'Get Course Plan Progress' },
  { method: 'GET', path: '/faculty/academics/course-files', name: 'Get Faculty Course Files' },
  { method: 'GET', path: '/faculty/academics/course-plans/template/download', name: 'Download Course Plan Template' },
  { method: 'GET', path: '/faculty/academics/course-plans/template/download-csv', name: 'Download CSV Template' },
];

const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

async function testEndpoint(endpoint) {
  const url = `${BASE_URL}${endpoint.path}`;
  
  try {
    const options = {
      method: endpoint.method,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${TEST_TOKEN}`
      }
    };

    if (endpoint.body && (endpoint.method === 'POST' || endpoint.method === 'PUT')) {
      options.body = JSON.stringify(endpoint.body);
    }

    const response = await fetch(url, options);
    const contentType = response.headers.get('content-type');
    let data = '';
    
    if (contentType && contentType.includes('application/json')) {
      data = await response.json();
    } else if (contentType && contentType.includes('text/plain')) {
      data = await response.text();
    } else {
      data = `[${contentType || 'unknown'} content]`;
    }

    const status = response.status;
    const statusColor = status >= 400 ? colors.red : status >= 300 ? colors.yellow : colors.green;
    
    console.log(`${statusColor}${status}${colors.reset} ${endpoint.method} ${endpoint.path}`);
    console.log(`   ${endpoint.name}`);
    
    if (status >= 400) {
      console.log(`   ${colors.red}Error:${colors.reset}`, typeof data === 'string' ? data.substring(0, 100) : data.message || 'Unknown error');
    }
    
    return {
      endpoint: endpoint.name,
      path: endpoint.path,
      method: endpoint.method,
      status,
      success: status < 400,
      data: typeof data === 'object' ? data : data.substring(0, 200)
    };
  } catch (error) {
    console.log(`${colors.red}ERROR${colors.reset} ${endpoint.method} ${endpoint.path}`);
    console.log(`   ${endpoint.name}`);
    console.log(`   ${colors.red}${error.message}${colors.reset}`);
    
    return {
      endpoint: endpoint.name,
      path: endpoint.path,
      method: endpoint.method,
      status: 0,
      success: false,
      error: error.message
    };
  }
}

async function runTests() {
  console.log(`\n${colors.cyan}====== FACULTY ACADEMICS MODULE - ENDPOINT VERIFICATION ======${colors.reset}\n`);
  
  if (TEST_TOKEN === 'your-test-token-here') {
    console.log(`${colors.yellow}⚠️  Using default test token. Set TEST_TOKEN environment variable for actual testing.${colors.reset}\n`);
  }
  
  console.log(`Testing ${ENDPOINTS.length} endpoints...\n`);
  
  const results = [];
  
  for (const endpoint of ENDPOINTS) {
    const result = await testEndpoint(endpoint);
    results.push(result);
    
    // Add small delay between requests
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  
  // Summary
  console.log(`\n${colors.cyan}====== TEST SUMMARY ======${colors.reset}\n`);
  
  const passed = results.filter(r => r.success).length;
  const failed = results.filter(r => !r.success).length;
  
  console.log(`${colors.green}Passed: ${passed}${colors.reset}`);
  console.log(`${colors.red}Failed: ${failed}${colors.reset}`);
  console.log(`Total: ${results.length}\n`);
  
  if (failed > 0) {
    console.log(`${colors.red}Failed Endpoints:${colors.reset}\n`);
    results.filter(r => !r.success).forEach(r => {
      console.log(`${colors.red}✗${colors.reset} ${r.method} ${r.path}`);
      console.log(`  ${r.endpoint}`);
      if (r.error) {
        console.log(`  Error: ${r.error}`);
      }
      console.log();
    });
  }
  
  process.exit(failed > 0 ? 1 : 0);
}

// Run tests
runTests().catch(error => {
  console.error(`${colors.red}Test suite error: ${error.message}${colors.reset}`);
  process.exit(1);
});
