import asyncHandler from '../../middleware/async.js';
import ErrorResponse from '../../utils/errorResponse.js';
import { models } from '../../models/index.js';

const { Student, MentorAllocation, StudentBio, Department } = models;

// @route   GET /api/v1/faculty/mentorship/my-mentees
// @desc    Get all mentees assigned to the logged-in faculty
// @access  Private (Faculty)
export const getMyMentees = asyncHandler(async (req, res, next) => {
  const facultyId = req.user.faculty_id;
  const { academic_year } = req.query;

  const allocations = await MentorAllocation.findAll({
    where: { faculty_id: facultyId, status: 'active', ...(academic_year && { academic_year }) },
    attributes: ['student_id']
  });

  if (!allocations.length) {
    return res.status(200).json({ success: true, count: 0, data: [] });
  }

  const studentIds = allocations.map(a => a.student_id);

  const students = await Student.findAll({
    where: { id: studentIds, status: 'active' },
    attributes: ['id', 'studentId', 'rollNumber', 'firstName', 'lastName', 'email', 'phone', 'gender', 'photo', 'year', 'semester', 'batch'],
    include: [
      { model: Department, as: 'department', attributes: ['short_name'] },
      { model: models.StudentBio, as: 'bio' }
    ]
  });

  const result = students.map(s => {
    const obj = s.toJSON();
    const bio = obj.bio || {};
    const address = bio.address || {};
    const father = bio.parentInfo?.father || {};
    const mother = bio.parentInfo?.mother || {};
    const reference = bio.references?.[0] || {};
    // Safely parse year, handling "1", "2", "3", "4" or strings
    let yearStr = obj.year;
    if (yearStr === '1') yearStr = '1st';
    if (yearStr === '2') yearStr = '2nd';
    if (yearStr === '3') yearStr = '3rd';
    if (yearStr === '4') yearStr = 'Final';

    return {
      id: obj.id.toString(),
      photos: {
        studentPhoto: obj.photo || `https://ui-avatars.com/api/?name=${encodeURIComponent(obj.firstName + ' ' + obj.lastName)}&background=random`,
        familyPhoto: ''
      },
      basicInfo: {
        name: `${obj.firstName} ${obj.lastName}`,
        admissionNumber: obj.studentId || '',
        rollNumber: obj.rollNumber || '',
        registerNumber: obj.rollNumber || '',
        fullName: `${obj.firstName} ${obj.lastName}`,
        department: obj.department ? obj.department.short_name : '',
        year: yearStr,
        semester: obj.semester?.toString() || '',
        batch: obj.batch || '',
        admissionDate: '',
        natureOfResidence: ({ hosteller: 'Hosteller', day_scholar: 'Day Scholar', other: 'Other' })[bio.residenceType] || ''
      },
      personalInfo: {
        dob: bio.dateOfBirth || '',
        gender: obj.gender || '',
        bloodGroup: bio.bloodGroup || '',
        motherTongue: bio.motherTongue || '',
        email: obj.email || '',
        linkedin: bio.linkedinUrl || '',
        mobile: obj.phone || '',
        alternateMobile: bio.alternatePhone || '',
        address: address.street || '',
        city: address.city || '',
        state: address.state || '',
        pincode: address.pincode || '',
        nationality: bio.nationality || '',
        religion: bio.religion || '',
        category: bio.category || '',
        aadharNumber: bio.aadharNo || ''
      },
      academicInfo: obj.bio?.academics || {
        cgpa: '0.0',
        arrears: 0,
        attendance: '0%'
      },
      parentInfo: {
        fatherName: father.name || '',
        fatherOccupation: father.occupation || '',
        fatherPhone: father.phone || '',
        motherName: mother.name || '',
        motherOccupation: mother.occupation || '',
        motherPhone: mother.phone || '',
        siblings: bio.siblings || []
      },
      referenceInfo: {
        name: reference.name || '',
        phone: reference.phone || '',
        address: reference.address || '',
        occupation: reference.occupation || ''
      },
      documents: {},
      records: obj.bio?.records || [],
      extraCurricular: obj.bio?.extraCurricular || [],
      pendingChanges: []
    };
  });

  res.status(200).json({
    success: true,
    count: result.length,
    data: result
  });
});

// @route   GET /api/v1/faculty/mentorship/student/:studentId
// @desc    Get specific mentee's details including bio
// @access  Private (Faculty)
export const getMenteeDetails = asyncHandler(async (req, res, next) => {
  const facultyId = req.user.faculty_id;
  const { studentId } = req.params;
  const { academic_year } = req.query;

  // Verify the student is assigned to this faculty
  const isAssigned = await MentorAllocation.findOne({
    where: { faculty_id: facultyId, student_id: studentId, status: 'active', ...(academic_year && { academic_year }) }
  });

  if (!isAssigned) {
    return next(new ErrorResponse('You are not authorized to view this student or assignment is inactive', 403));
  }

  const student = await Student.findByPk(studentId, {
    include: [
      { model: Department, as: 'department', attributes: ['full_name', 'short_name'] },
      { model: StudentBio, as: 'bio' } // Assuming 'bio' is the association alias
    ]
  });

  if (!student) {
    return next(new ErrorResponse('Student not found', 404));
  }

  res.status(200).json({
    success: true,
    data: student
  });
});

// @route   PUT /api/v1/faculty/mentorship/student/:studentId
// @desc    Update mentee details (profile and bio fields)
// @access  Private (Faculty: own mentees only, Dept Admin: own department)
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const RESIDENCE = { hosteller: 'hosteller', 'day scholar': 'day_scholar', day_scholar: 'day_scholar', dayscholar: 'day_scholar', other: 'other' };

export const updateMenteeDetails = asyncHandler(async (req, res, next) => {
  const { studentId } = req.params;
  const updates = req.body || {};

  const student = await Student.findByPk(studentId);
  if (!student) {
    return next(new ErrorResponse('Student not found', 404));
  }

  // Authorization: a faculty member may only edit their own active mentees;
  // a HOD only students of their own department.
  if (req.user.role === 'department-admin') {
    if (req.user.department_id && student.departmentId !== req.user.department_id) {
      return next(new ErrorResponse('This student is not in your department', 403));
    }
  } else {
    const allocation = await MentorAllocation.findOne({
      where: { faculty_id: req.user.faculty_id, student_id: studentId, status: 'active' }
    });
    if (!allocation) {
      return next(new ErrorResponse('You are not the mentor of this student', 403));
    }
  }

  const str = (v) => (v === undefined || v === null ? '' : String(v).trim());

  // ---- Student (profile) columns ----
  if (updates.email !== undefined) {
    const email = str(updates.email);
    if (email && !/^\S+@\S+\.\S+$/.test(email)) {
      return next(new ErrorResponse('Enter a valid email address', 400));
    }
    student.email = email || student.email;
  }
  if (updates.mobile !== undefined) {
    const phone = str(updates.mobile);
    if (phone && !/^[0-9+\-\s]{7,20}$/.test(phone)) {
      return next(new ErrorResponse('Enter a valid mobile number', 400));
    }
    if (phone) student.phone = phone;
  }
  await student.save();

  // ---- Bio ----
  let bio = await StudentBio.findOne({ where: { studentId } });
  if (!bio) bio = await StudentBio.create({ studentId });

  if (updates.dob !== undefined) bio.dateOfBirth = str(updates.dob) || null;
  if (updates.bloodGroup !== undefined) {
    const bg = str(updates.bloodGroup).toUpperCase();
    if (bg && !BLOOD_GROUPS.includes(bg)) {
      return next(new ErrorResponse(`Blood group must be one of ${BLOOD_GROUPS.join(', ')}`, 400));
    }
    bio.bloodGroup = bg || null;
  }
  const simple = { motherTongue: 'motherTongue', linkedin: 'linkedinUrl', alternateMobile: 'alternatePhone', nationality: 'nationality', religion: 'religion', category: 'category', aadharNumber: 'aadharNo' };
  for (const [key, col] of Object.entries(simple)) {
    if (updates[key] !== undefined) bio[col] = str(updates[key]) || null;
  }
  if (updates.natureOfResidence !== undefined) {
    const r = RESIDENCE[str(updates.natureOfResidence).toLowerCase()];
    if (str(updates.natureOfResidence) && !r) {
      return next(new ErrorResponse('Nature of residence must be Hosteller, Day Scholar or Other', 400));
    }
    bio.residenceType = r || null;
  }

  if (['address', 'city', 'state', 'pincode'].some((k) => updates[k] !== undefined)) {
    const a = { ...(bio.address || {}) };
    if (updates.address !== undefined) a.street = str(updates.address);
    if (updates.city !== undefined) a.city = str(updates.city);
    if (updates.state !== undefined) a.state = str(updates.state);
    if (updates.pincode !== undefined) a.pincode = str(updates.pincode);
    bio.address = a;
  }

  const parentKeys = ['fatherName', 'fatherOccupation', 'fatherPhone', 'motherName', 'motherOccupation', 'motherPhone'];
  if (parentKeys.some((k) => updates[k] !== undefined)) {
    const p = { ...(bio.parentInfo || {}) };
    const father = { ...(p.father || {}) };
    const mother = { ...(p.mother || {}) };
    if (updates.fatherName !== undefined) father.name = str(updates.fatherName);
    if (updates.fatherOccupation !== undefined) father.occupation = str(updates.fatherOccupation);
    if (updates.fatherPhone !== undefined) father.phone = str(updates.fatherPhone);
    if (updates.motherName !== undefined) mother.name = str(updates.motherName);
    if (updates.motherOccupation !== undefined) mother.occupation = str(updates.motherOccupation);
    if (updates.motherPhone !== undefined) mother.phone = str(updates.motherPhone);
    bio.parentInfo = { ...p, father, mother };
  }

  if (updates.siblings !== undefined) {
    let sib = updates.siblings;
    if (typeof sib === 'string') {
      try { sib = JSON.parse(sib); } catch { return next(new ErrorResponse('Invalid siblings data', 400)); }
    }
    if (!Array.isArray(sib)) return next(new ErrorResponse('Invalid siblings data', 400));
    bio.siblings = sib;
  }

  const refKeys = { ref_name: 'name', ref_phone: 'phone', ref_address: 'address', ref_occupation: 'occupation' };
  if (Object.keys(refKeys).some((k) => updates[k] !== undefined)) {
    const refs = Array.isArray(bio.references) ? [...bio.references] : [];
    const r = { ...(refs[0] || {}) };
    for (const [k, f] of Object.entries(refKeys)) {
      if (updates[k] !== undefined) r[f] = str(updates[k]);
    }
    refs[0] = r;
    bio.references = refs;
  }

  for (const field of ['academics', 'records', 'extraCurricular']) {
    if (updates[field] !== undefined) bio[field] = updates[field];
  }

  await bio.save();

  res.status(200).json({
    success: true,
    message: 'Mentee details updated successfully'
  });
});
