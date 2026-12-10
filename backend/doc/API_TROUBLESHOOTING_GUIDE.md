# API Troubleshooting & Common Errors Guide

## Table of Contents
1. [HTTP Status Codes](#http-status-codes)
2. [Student API Errors](#student-api-errors)
3. [Faculty API Errors](#faculty-api-errors)
4. [Common Issues & Solutions](#common-issues--solutions)
5. [Debugging Checklist](#debugging-checklist)

---

## HTTP Status Codes

| Code | Meaning | Likely Cause |
|------|---------|--------------|
| 200 | Success | Operation completed successfully |
| 400 | Bad Request | Invalid data, missing required fields, parsing error |
| 401 | Unauthorized | Missing or invalid authentication token |
| 403 | Forbidden | Insufficient permissions for the operation |
| 404 | Not Found | Student/Faculty ID doesn't exist |
| 409 | Conflict | Duplicate unique value (e.g., duplicate studentId) |
| 500 | Server Error | Database/server issue, check backend logs |

---

## Student API Errors

### GET /students
**Possible Errors**:

```json
{
  "success": false,
  "message": "Invalid page number"
}
```
**Solution**: Ensure `page` query parameter is a positive integer

```json
{
  "success": false,
  "message": "Invalid department ID"
}
```
**Solution**: Ensure department filter uses valid department.id from database

### GET /students/:id
**Possible Errors**:

```json
{
  "success": false,
  "message": "Student not found with id of 999"
}
```
**Solution**: Verify student ID exists in database. Use `GET /students` to find valid IDs

### PUT /students/:id
**Possible Errors**:

```json
{
  "success": false,
  "message": "Student ID '12345' is already in use by another student"
}
```
**Solution**: Choose a unique studentId or check the student you're copying from

```json
{
  "success": false,
  "message": "Failed to update student: Database error"
}
```
**Solution**: 
- Check required fields are not empty
- Verify departmentId exists
- Ensure dates are in valid format (YYYY-MM-DD)

```json
{
  "success": false,
  "message": "Invalid field 'unknownField'"
}
```
**Solution**: Only send valid student/bio fields (see schema docs)

### POST /students
**Possible Errors**:

```json
{
  "success": false,
  "message": "Student ID is required"
}
```
**Solution**: Include `studentId` in request body

```json
{
  "success": false,
  "message": "Email is required"
}
```
**Solution**: Include `email` in request body

---

## Faculty API Errors

### GET /faculty
**Possible Errors**:

```json
{
  "success": false,
  "message": "Invalid department ID format"
}
```
**Solution**: Ensure department query parameter is a valid integer

### GET /faculty/:id
**Possible Errors**:

```json
{
  "success": false,
  "message": "Faculty not found"
}
```
**Solution**: Verify faculty_id exists. Use `GET /faculty` to find valid IDs

### PUT /faculty/:id
**Possible Errors**:

```json
{
  "success": false,
  "message": "Failed to update faculty: Column 'department_id' doesn't exist"
}
```
**Solution**: Check your field names - use snake_case (e.g., `department_id` not `departmentId`)

```json
{
  "success": false,
  "message": "Email is not unique"
}
```
**Solution**: Choose a unique email or verify no other faculty has it

### POST /faculty
**Possible Errors**:

```json
{
  "success": false,
  "message": "Name is required"
}
```
**Solution**: Include `Name` (capitalized) in request body

```json
{
  "success": false,
  "message": "Faculty college code already exists"
}
```
**Solution**: Use unique faculty_college_code

---

## Common Issues & Solutions

### Issue: Form Doesn't Load Initial Data

**Symptoms**:
- Edit form shows empty fields
- Date fields show "Invalid Date"
- Department dropdown shows no selection

**Debugging**:
1. Open DevTools (F12) → Network tab
2. Click Edit button, observe GET request to `/api/v1/students/:id`
3. Check response in DevTools
4. Verify response includes all expected fields

**Solutions**:
```
✓ Clear browser cache (Ctrl+Shift+Delete)
✓ Hard refresh page (Ctrl+Shift+R)
✓ Check API response has all fields
✓ Verify initialData is being passed to form
✓ Check form's useEffect for data initialization
```

### Issue: Update Returns 400 Bad Request

**Debugging Steps**:

1. Open Network tab in DevTools
2. Attempt update operation
3. Click on the failed PUT request
4. Check Request → Payload or Request body
5. Check Response → see error message

**Common Causes & Fixes**:

```javascript
// ❌ Wrong: Sending computed/frontend-only fields
{
  "name": "John Doe",           // ❌ Should be firstName + lastName
  "avatar": "...",              // ❌ Remove this
  "departmentName": "CSE",      // ❌ Should be departmentId (number)
}

// ✓ Correct:
{
  "firstName": "John",
  "lastName": "Doe",
  "departmentId": 1,
  "year": 3,
  "semester": 5
}
```

```javascript
// ❌ Wrong: Invalid date format
{
  "admissionDate": "05/15/2020"  // ❌ Wrong format
}

// ✓ Correct:
{
  "admissionDate": "2020-05-15"  // ✓ YYYY-MM-DD format
}
```

```javascript
// ❌ Wrong: String instead of number
{
  "semester": "5",       // ❌ String
  "year": "3",          // ❌ String
  "departmentId": "1"   // ❌ String
}

// ✓ Correct:
{
  "semester": 5,        // ✓ Number
  "year": 3,           // ✓ Number
  "departmentId": 1    // ✓ Number
}
```

### Issue: Duplicate Student ID Error

**Scenario**: Trying to update student and getting duplicate studentId error

**Debugging**:
```bash
# Check current studentId
SELECT id, studentId, firstName, lastName FROM students WHERE studentId = '12345';

# If multiple rows, you have duplicates
```

**Solutions**:
1. Use a unique studentId
2. Or query database to find unused IDs
3. Ask database admin to clean duplicates

### Issue: Filters Reset After Edit

**Symptoms**:
- Had department filter applied
- Clicked Edit on a student
- After saving, all filters reset
- List shows all students instead of filtered

**Status**: ✓ **FIXED** - This should not happen anymore

**Verification**:
```javascript
// Check that handleSave calls loadData() not navigate()
// In Students.tsx, handleSave should have:
setFormModal({ open: false, mode: 'add' });
await loadData(); // This reloads with current filters
```

---

## Debugging Checklist

### Before Reporting Issues

- [ ] Check browser console for JavaScript errors (F12)
- [ ] Check DevTools Network tab for failed API calls
- [ ] Verify auth token is present in requests
- [ ] Confirm ID exists in database before trying to edit
- [ ] Validate data format matches schema
- [ ] Check error message in API response (usually descriptive)
- [ ] Clear browser cache and hard refresh
- [ ] Restart backend server
- [ ] Check `.env` file for correct database credentials

### Backend Debugging

```bash
# Check if backend is running
netstat -an | grep 5000

# Restart backend
ctrl+c  # Stop current
npm start  # Start again

# View logs (if available)
tail -f backend/logs/app.log

# Test endpoint directly with curl
curl -X GET http://localhost:5000/api/v1/students \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json"
```

### Frontend Debugging

```javascript
// Open browser console and manually test API
const token = localStorage.getItem('authToken');
fetch('/api/v1/students/1', {
  headers: {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json'
  }
})
.then(r => r.json())
.then(d => console.log(d))
.catch(e => console.error(e));
```

---

## Verification Endpoints

### Test Student Creation & Update

```bash
# List students
curl http://localhost:5000/api/v1/students?limit=5 \
  -H "Authorization: Bearer TOKEN"

# Get specific student
curl http://localhost:5000/api/v1/students/1 \
  -H "Authorization: Bearer TOKEN"

# Update student
curl -X PUT http://localhost:5000/api/v1/students/1 \
  -H "Authorization: Bearer TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "firstName": "Updated",
    "lastName": "Name",
    "email": "updated@example.com"
  }'
```

### Test Faculty Creation & Update

```bash
# List faculty
curl http://localhost:5000/api/v1/faculty?limit=5 \
  -H "Authorization: Bearer TOKEN"

# Get specific faculty
curl http://localhost:5000/api/v1/faculty/406 \
  -H "Authorization: Bearer TOKEN"

# Update faculty
curl -X PUT http://localhost:5000/api/v1/faculty/406 \
  -H "Authorization: Bearer TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "Name": "Dr. Updated Name",
    "email": "updated@example.com"
  }'
```

---

## Performance Issues

### Slow Student/Faculty List Load

**Causes & Solutions**:
```
1. Too many records
   → Use pagination (limit query parameter)
   → Apply filters to reduce result set
   
2. Complex relationships loading
   → Check if all associations needed
   → Consider lazy loading
   
3. Large photo files
   → Compress images before upload
   → Limit preview sizes
```

### Form Modal Slow to Open

**Causes & Solutions**:
```
1. Initial data not cached
   → Pre-load data when row is rendered
   → Use React.memo for form components
   
2. Heavy form with many fields
   → Consider splitting into tabs
   → Lazy load optional sections
```

---

## Database Query Examples

### Find Duplicate Student IDs
```sql
SELECT studentId, COUNT(*) as count FROM students 
WHERE studentId IS NOT NULL 
GROUP BY studentId 
HAVING count > 1;
```

### Count Students by Department
```sql
SELECT d.short_name, COUNT(s.id) as count 
FROM students s 
RIGHT JOIN departments d ON s.departmentId = d.id 
GROUP BY d.id, d.short_name;
```

### Find Students Without Department
```sql
SELECT id, firstName, lastName 
FROM students 
WHERE departmentId IS NULL;
```

### Check Faculty with Invalid Department
```sql
SELECT f.faculty_id, f.Name 
FROM faculty_profiles f 
LEFT JOIN departments d ON f.department_id = d.id 
WHERE d.id IS NULL AND f.department_id IS NOT NULL;
```

---

## Getting Help

### Information to Include When Reporting Issues

1. **Exact steps to reproduce**:
   ```
   1. Navigate to /admin/superadmin/students
   2. Click filter dropdown
   3. Select Department: CSE
   4. List shows 5 students
   5. Click Edit on first student
   6. Form [shows/doesn't show] data
   ```

2. **Error message** (from API response or browser console):
   ```
   Copy exact error text here
   ```

3. **DevTools Network Request/Response**:
   ```
   Method: PUT
   URL: /api/v1/students/1
   Status: 400
   Response: {"success": false, "message": "..."}
   ```

4. **Environment Info**:
   - Backend running? Yes/No
   - Auth token valid? Yes/No
   - Browser: Chrome/Firefox/Safari
   - Any console errors? Yes/No

---

**Last Updated**: April 2, 2026
**Version**: 1.0
**Status**: All major issues fixed and verified ✓
