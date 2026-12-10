# Dynamic Timetable with Alteration Overlay — Implementation Plan

## Goal
Make the timetable view dynamic so that when a faculty leave alteration is approved, the timetable automatically shows the substitute faculty for the affected period — and returns to the original faculty after the leave ends — **without ever modifying the base timetable data**.

---

## Architecture Overview

```
faculty_substitutes (approved by substitute)
        │  JSON reason field contains:
        │  { period_slot_id, class_id, master_id, startDate, endDate, ... }
        ▼
Leave Request (hod_approved)
        │  HOD verifies and approves the substitution plan
        ▼
timetable_overlay (auto-populated by Timetable Incharge)
        │  Timetable Incharge applies the alteration
        │  overlay_date, period_slot_id, substitute_faculty_id, status='active'
        ▼
EXISTING VIEW: v_effective_timetable (already uses timetable_overlay!)
        │
        │  COALESCE(overlay.substitute_faculty_id, master.faculty_id)
        ▼
Backend API (updated to query v_effective_timetable for a specific date)
        ▼
Frontend Timetable.tsx (shows alteration badge + tooltip)
```

---

## Key Design Decisions

> [!IMPORTANT]
> The `timetable_master_slots` table is **NEVER modified**. All alterations are overlaid using `timetable_overlay`.

> [!NOTE]
> **Using existing infrastructure**: The database already has `v_effective_timetable` which LEFT JOINs `timetable_overlay` and uses COALESCE to show substitute faculty. The `timetable_overlay` table is currently **empty**. The plan is to **populate `timetable_overlay`** from approved `faculty_substitutes` data, making `v_effective_timetable` fully dynamic automatically.

> [!IMPORTANT]
> **Approval Flow Change**: The overlay is **NOT** created immediately when the HOD approves the leave. It requires a sequential 4-step approval flow: Faculty Request -> Substitute Accepts -> HOD Approves -> Timetable Incharge Applies (which creates the overlay).

---

## Proposed Changes

### 1. Database — No New Views Needed

The existing `v_effective_timetable` view already handles overlays perfectly:
```sql
COALESCE(tov.substitute_faculty_id, tms.faculty_id) AS effective_faculty_id
COALESCE(tov.substitute_subject_id, tms.subject_id) AS effective_subject_id
```
We just need to **populate `timetable_overlay`** when the Timetable Incharge applies the alteration.

---

### 2. Backend — Alteration Application (Overlay Sync)

#### [MODIFY] `backend/controllers/faculty/alterationApply.controller.js`

In `applyTimetableAlterations`, which is called by the Timetable Incharge:
- Verify the leave has `overall_status === 'hod_approved'`
- Query `faculty_substitutes` linked to the leave (`leave_id = leave.id`)
- Parse JSON `reason` field of each substitute to extract `{ period_slot_id, master_id, date/start_date }`
- For each substitute record, insert a row into `timetable_overlay` for the specific `start_date` (which matches the period's date):
  ```sql
  INSERT INTO timetable_overlay 
    (master_id, overlay_date, period_slot_id, original_faculty_id, 
     substitute_faculty_id, reason, leave_request_id, status, created_by)
  VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)
  ```
- Change the leave's overall status to `timetable_approved` (or `executive_pending` if >2 days).

#### [MODIFY] `backend/controllers/leave-attendance/leave.controller.js`
When a leave is `rejected` or `cancelled`:
- UPDATE `timetable_overlay` SET `status = 'cancelled'` WHERE `leave_request_id = leave.id`

---

### 3. Backend — Timetable Display Controller

#### [MODIFY] `backend/controllers/timetable/timetable-display.controller.js`

Add a new `getEffectiveClassTimetable` function that:
- Accepts `classId` and a `date` query param (defaults to today)
- Queries `v_effective_timetable` using raw SQL filtered by `class_id` and checks `overlay_date` for the given date
- Returns enriched slot data including:
  - `isAlteration: boolean` (whether `source === 'overlay'`)
  - `substituteFacultyName`, `originalFacultyName`
  - `alterationEndDate` (from linked `faculty_substitutes`)

Also update `getClassTimetable` (the existing Sequelize-based one) to additionally attach alteration info from `timetable_overlay`.

#### [MODIFY] `backend/routes/timetable/timetable-display.routes.js`
- Add route: `GET /api/v1/timetable/view/:classId` — returns effective timetable for class

---

### 4. Frontend — Timetable.tsx

#### [MODIFY] `frontend/src/pages/admin/department-admin/pages/Timetable.tsx`

- Update API call to use `/api/v1/timetable/view/:classId?date=YYYY-MM-DD`
- Update cell rendering:
  - If `slot.isAlteration === true`: show **orange/yellow badge** "Alteration" on the cell
  - Display substitute faculty name
  - Show tooltip: *"Original: [name] (on leave until [date])"*

#### Frontend Faculty Timetable (if applicable)
- `getMyTimetable` also updated to reflect active overlays for substitute duties

---

## Implementation Steps (Execution Order)

1. **Verify 4-step Flow** — Ensure Faculty -> Substitute -> HOD -> Timetable Incharge flow correctly updates statuses and triggers notifications.
2. **Update `alterationApply.controller.js`** — populate `timetable_overlay` accurately based on the specific date of each substitution period.
3. **Update `timetable-display.controller.js`** — add `getEffectiveClassTimetable` using raw SQL on `v_effective_timetable`.
4. **Update `timetable-display.routes.js`** — add new `/view/:classId` route.
5. **Update frontend `Timetable.tsx`** — call new API, render alteration badges.

---

## Verification Plan

### Manual Verification
1. Faculty applies for leave with substitute plan -> Status is `substitute_pending`.
2. Substitute accepts the request -> Status is `substitute_approved`.
3. HOD views and approves the leave -> Status is `hod_approved`.
4. Timetable Incharge views the application queue and applies the alteration -> Status is `timetable_approved`, and `timetable_overlay` is populated.
5. View class timetable -> affected period should show substitute faculty + "Alteration" badge.
6. Cancel/reject the leave -> overlay status changes to `cancelled` -> timetable reverts.
