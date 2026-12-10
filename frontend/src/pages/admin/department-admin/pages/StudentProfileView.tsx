import { Avatar } from "@/pages/faculty/components/mentor/Avatar";
import { MainLayout } from "@/pages/admin/department-admin/components/layout/MainLayout";
import { useState } from "react";
import { motion } from "framer-motion";
import { useMentor } from "@/pages/admin/department-admin/context";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, AlertCircle, Check, X } from "lucide-react";
import { StudentProfile } from "@/pages/admin/department-admin/data/menteeStudents";
import { MentorStudentSidebar } from "@/pages/faculty/components/mentor/MentorStudentSidebar";
import { EditableSection } from "@/pages/faculty/components/mentor/EditableSection";
import { AcademicsPlaceholder } from "@/pages/faculty/components/mentor/AcademicsPlaceholder";
import { SiblingsEditor } from "@/pages/faculty/components/mentor/SiblingsEditor";
import { AcademicsView } from "@/pages/faculty/components/mentor/AcademicsView";
import { RecordsView } from "@/pages/faculty/components/mentor/RecordsView";
import { ExtraCurricularView } from "@/pages/faculty/components/mentor/ExtraCurricularView";

type TabType = "basic" | "personal" | "parent" | "reference" | "photos";

const tabs: Array<{ id: TabType; label: string; icon: string }> = [
  { id: "basic", label: "BASIC INFO", icon: "" },
  { id: "personal", label: "PERSONAL INFO", icon: "" },
  { id: "parent", label: "PARENT INFO", icon: "" },
  { id: "reference", label: "REFERENCE", icon: "" },
  { id: "photos", label: "PHOTOS", icon: "" },
];

export function StudentProfileView() {
  const { studentId } = useParams<{ studentId: string }>();
  const { getStudentById, approvePendingChange, rejectPendingChange, updateStudentData } = useMentor();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<TabType>("basic");
  const [activeMenu, setActiveMenu] = useState("profile");
  const [isMentorMode] = useState(true);

  const student = studentId ? getStudentById(studentId) : undefined;

  if (!student) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-xl text-gray-600">Student not found</p>
      </div>
    );
  }

  // Returns an error message when saving fails so the form stays open.
  const handleSaveSection = async (_sectionName: string, updatedFields: Record<string, any>): Promise<string | void> => {
    if (!studentId) return;
    const result = await updateStudentData(studentId, updatedFields);
    if (!result.ok) return result.message;
  };
  // Reference fields share names with personal fields, so they travel with a prefix.
  const saveReference = (fields: Record<string, string>) =>
    handleSaveSection("Reference", Object.fromEntries(Object.entries(fields).map(([k, v]) => [`ref_${k}`, v])));

  return (
    <MainLayout hideHeader={true}>
    <div className="flex flex-col lg:flex-row gap-6 items-start">
      {/* Sidebar */}
      <MentorStudentSidebar activeSection={activeMenu} onSectionChange={setActiveMenu} />

      {/* Main Content */}
      <div className="flex-1 min-w-0 w-full">
        {(activeMenu === "profile" || activeMenu === "academics" || activeMenu === "records" || activeMenu === "activities") && (
          <>
            {/* Header */}
            <div className="widget-card p-5 mb-6">
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="flex items-center gap-2 text-[#511414] hover:text-[#511414] mb-4 text-sm font-semibold"
              >
                <ArrowLeft size={18} />
                Back to Students
              </button>
              <div className="flex items-center gap-5">
                <Avatar src={student.photos.studentPhoto} name={student.basicInfo.name} className="w-20 h-20" />
                <div className="min-w-0">
                  <h1 className="page-header font-serif truncate">{student.basicInfo.name}</h1>
                  <p className="text-muted-foreground">
                    {student.basicInfo.department} · {student.basicInfo.year} Year
                  </p>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    Admission No: {student.basicInfo.admissionNumber || student.id} · Roll: {student.basicInfo.rollNumber || "—"}
                  </p>
                </div>
              </div>
            </div>

            {/* Content Based on Active Section */}
            <div>
              {activeMenu === "profile" && (
                <>
                  {/* Profile Tabs */}
                  <div className="widget-card mb-6">
                    <div className="px-2 flex gap-1 overflow-x-auto">
                      {tabs.map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setActiveTab(tab.id)}
                          className={`px-5 py-3.5 font-semibold text-sm whitespace-nowrap transition-colors relative ${activeTab === tab.id ? "text-[#511414]" : "text-muted-foreground hover:text-foreground"}`}
                        >
                          {tab.label}
                          {activeTab === tab.id && <span className="absolute bottom-0 left-2 right-2 h-0.5 bg-[#511414] rounded" />}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Tab Content */}
                  <div>
                    <motion.div
                      key={activeTab}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      transition={{ duration: 0.3 }}
                    >
                      {activeTab === "basic" && (
                        <EditableSection
                          title="Basic Information"
                          fields={[
                            { key: "name", label: "Name", value: student.basicInfo.name, readOnly: true },
                            { key: "admissionNumber", label: "Admission Number", value: student.basicInfo.admissionNumber, readOnly: true },
                            { key: "rollNumber", label: "Roll Number", value: student.basicInfo.rollNumber, readOnly: true },
                            { key: "registerNumber", label: "Register Number", value: student.basicInfo.registerNumber, readOnly: true },
                            { key: "fullName", label: "Full Name", value: student.basicInfo.fullName, readOnly: true },
                            { key: "department", label: "Department", value: student.basicInfo.department, readOnly: true },
                            { key: "year", label: "Year", value: student.basicInfo.year, readOnly: true },
                            { key: "semester", label: "Semester", value: student.basicInfo.semester, readOnly: true },
                            { key: "batch", label: "Batch", value: student.basicInfo.batch, readOnly: true },
                            { key: "admissionDate", label: "Admission Date", value: student.basicInfo.admissionDate, readOnly: true },
                            { key: "natureOfResidence", label: "Nature of Residence", value: student.basicInfo.natureOfResidence, type: "select", options: ["Hosteller", "Day Scholar", "Other"] },
                          ]}
                          isMentorMode={isMentorMode}
                          onSave={(fields) => handleSaveSection("Basic Info", fields)}
                        />
                      )}

                      {activeTab === "personal" && (
                        <>
                          <EditableSection
                            title="Personal Information"
                            fields={[
                              { key: "dob", label: "Date of Birth", value: student.personalInfo.dob, type: "date" },
                              { key: "gender", label: "Gender", value: student.personalInfo.gender, readOnly: true },
                              { key: "bloodGroup", label: "Blood Group", value: student.personalInfo.bloodGroup, type: "select", options: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] },
                              { key: "motherTongue", label: "Mother Tongue", value: student.personalInfo.motherTongue },
                              { key: "email", label: "Email", value: student.personalInfo.email, type: "email" },
                              { key: "linkedin", label: "LinkedIn", value: student.personalInfo.linkedin },
                              { key: "mobile", label: "Mobile", value: student.personalInfo.mobile, type: "tel" },
                              { key: "alternateMobile", label: "Alternate Mobile", value: student.personalInfo.alternateMobile, type: "tel" },
                              { key: "address", label: "Address", value: student.personalInfo.address },
                              { key: "city", label: "City", value: student.personalInfo.city },
                              { key: "state", label: "State", value: student.personalInfo.state },
                              { key: "pincode", label: "Pincode", value: student.personalInfo.pincode },
                              { key: "nationality", label: "Nationality", value: student.personalInfo.nationality },
                              { key: "religion", label: "Religion", value: student.personalInfo.religion },
                              { key: "category", label: "Category", value: student.personalInfo.category },
                              { key: "aadharNumber", label: "Aadhar Number", value: student.personalInfo.aadharNumber },
                            ]}
                            isMentorMode={isMentorMode}
                            onSave={(fields) => handleSaveSection("Personal Info", fields)}
                          />

                          {/* Pending Changes */}
                          {student.pendingChanges.length > 0 && (
                            <motion.div
                              initial={{ opacity: 0, scale: 0.95 }}
                              animate={{ opacity: 1, scale: 1 }}
                              className="bg-amber-50 border border-amber-200 rounded-xl p-6"
                            >
                              <h3 className="text-lg font-bold text-yellow-800 mb-4 flex items-center gap-2">
                                <AlertCircle size={20} />
                                Pending Changes for Approval
                              </h3>
                              <div className="space-y-4">
                                {student.pendingChanges.map((change, idx) => (
                                  <motion.div
                                    key={idx}
                                    initial={{ opacity: 0, x: -10 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    className="bg-white p-4 rounded-lg flex items-center justify-between border border-yellow-200"
                                  >
                                    <div>
                                      <p className="font-semibold text-gray-800">{change.field}</p>
                                      <p className="text-sm text-gray-600">
                                        <span className="line-through">{change.oldValue}</span> <span className="text-blue-600 font-semibold">{change.newValue}</span>
                                      </p>
                                    </div>
                                    <div className="flex gap-2">
                                      <motion.button
                                        whileHover={{ scale: 1.1 }}
                                        whileTap={{ scale: 0.95 }}
                                        onClick={() => approvePendingChange(student.id, change.field)}
                                        className="p-2 bg-green-500 text-white rounded-lg hover:bg-green-600 transition-colors"
                                      >
                                        <Check size={18} />
                                      </motion.button>
                                      <motion.button
                                        whileHover={{ scale: 1.1 }}
                                        whileTap={{ scale: 0.95 }}
                                        onClick={() => rejectPendingChange(student.id, change.field)}
                                        className="p-2 bg-red-500 text-white rounded-lg hover:bg-red-600 transition-colors"
                                      >
                                        <X size={18} />
                                      </motion.button>
                                    </div>
                                  </motion.div>
                                ))}
                              </div>
                            </motion.div>
                          )}
                        </>
                      )}

                      {activeTab === "parent" && (
                        <div className="space-y-6">
                          <EditableSection
                            title="Father's Information"
                            fields={[
                              { key: "fatherName", label: "Name", value: student.parentInfo.fatherName },
                              { key: "fatherOccupation", label: "Occupation", value: student.parentInfo.fatherOccupation },
                              { key: "fatherPhone", label: "Phone", value: student.parentInfo.fatherPhone, type: "tel" },
                            ]}
                            isMentorMode={isMentorMode}
                            onSave={(fields) => handleSaveSection("Father Info", fields)}
                          />

                          <EditableSection
                            title="Mother's Information"
                            fields={[
                              { key: "motherName", label: "Name", value: student.parentInfo.motherName },
                              { key: "motherOccupation", label: "Occupation", value: student.parentInfo.motherOccupation },
                              { key: "motherPhone", label: "Phone", value: student.parentInfo.motherPhone, type: "tel" },
                            ]}
                            isMentorMode={isMentorMode}
                            onSave={(fields) => handleSaveSection("Mother Info", fields)}
                          />

                          <SiblingsEditor
                            siblings={student.parentInfo.siblings}
                            onUpdate={(siblings) => handleSaveSection("Siblings", { siblings: JSON.stringify(siblings) })}
                            isMentorMode={isMentorMode}
                          />
                        </div>
                      )}

                      {activeTab === "reference" && (
                        <EditableSection
                          title="Reference Information"
                          fields={[
                            { key: "name", label: "Name", value: student.referenceInfo.name },
                            { key: "phone", label: "Phone", value: student.referenceInfo.phone, type: "tel" },
                            { key: "address", label: "Address", value: student.referenceInfo.address },
                            { key: "occupation", label: "Occupation", value: student.referenceInfo.occupation },
                          ]}
                          isMentorMode={isMentorMode}
                          onSave={saveReference}
                        />
                      )}

                      {activeTab === "photos" && (
                        <div className="grid md:grid-cols-2 gap-6">
                          <div className="widget-card p-5">
                            <h3 className="section-title mb-4">Student Photo</h3>
                            <img src={student.photos.studentPhoto} alt="Student" className="w-full h-80 object-cover rounded-lg bg-muted" />
                          </div>
                          <div className="widget-card p-5">
                            <h3 className="section-title mb-4">Family Photo</h3>
                            {student.photos.familyPhoto ? (
                              <img src={student.photos.familyPhoto} alt="Family" className="w-full h-80 object-cover rounded-lg bg-muted" />
                            ) : (
                              <div className="w-full h-80 rounded-lg bg-muted flex items-center justify-center text-muted-foreground">
                                No family photo uploaded
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </motion.div>
                  </div>
                </>
              )}

              {activeMenu === "academics" && (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="widget-card p-6"
                >
                  <AcademicsView student={student} onSave={handleSaveSection} isMentorMode={isMentorMode} />
                </motion.div>
              )}

              {activeMenu === "records" && (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="widget-card p-6"
                >
                  <RecordsView student={student} onSave={handleSaveSection} isMentorMode={isMentorMode} />
                </motion.div>
              )}

              {activeMenu === "activities" && (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="widget-card p-6"
                >
                  <ExtraCurricularView student={student} onSave={handleSaveSection} isMentorMode={isMentorMode} />
                </motion.div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
    </MainLayout>
  );
}


