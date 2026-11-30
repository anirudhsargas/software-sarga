import { usePageTitle } from '../hooks/usePageTitle';
import React, { useEffect, useState, useMemo } from 'react';
import { useDebounce } from '../hooks/useDebounce';
import { User, Users, Loader2, Plus, X, Edit2, Trash2, Key, BarChart3, Banknote, Calendar, LogIn, LogOut, Settings, Search, Camera, Phone, Mail, Briefcase, DollarSign, MapPin, Building2, Star } from 'lucide-react';
import HolidayCalendar from '../components/HolidayCalendar';
import SecureImage from '../components/SecureImage';
import { useNavigate } from 'react-router-dom';
import auth from '../services/auth';
import api, { imgUrl } from '../services/api';
import ImageCropModal from '../components/ImageCropModal';
import Pagination from '../components/Pagination';
import { useConfirm } from '../contexts/ConfirmContext';
import toast from 'react-hot-toast';
import CountryCodeSelect from '../components/CountryCodeSelect';
import { formatForDisplay } from '../utils/phone';
import { filterMobile } from '../utils/validators';

import BranchSelect from '../components/ui/BranchSelect';
import PageContainer from '../components/ui/PageContainer';
import './StaffManagement.css';

const roleBadgeClass = (role) => {
  const map = {
    'Front Office': 'staff-role-badge--front-office',
    'Designer': 'staff-role-badge--designer',
    'Printer': 'staff-role-badge--printer',
    'Accountant': 'staff-role-badge--accountant',
    'Admin': 'staff-role-badge--admin',
  };
  return map[role] || 'staff-role-badge--other';
};

const StaffRow = React.memo(({ staff: s, navigate, setSelectedStaff, setShowEditModal, setEditStaffImage, setEditStaffPreview, handleDelete, isAdmin, handleResetPassword, handleMarkAttendance, todayAttendance, onOpenSettings, userRole, fetchBranchAssignments }) => {
  const att = todayAttendance[s.id];
  const isPresent = att?.in_time && !att?.out_time;
  return (
    <tr className="staff-row" onDoubleClick={() => navigate(`/dashboard/employee/${s.id}`)} title="Double click to view dashboard">
      <td>
        <div className="staff-name-cell">
          <div className="staff-avatar-sm">
            {s.image_url ? (
              <SecureImage src={s.image_url} alt={s.name} width={34} height={34} onError={(e) => { e.currentTarget.src = ''; e.currentTarget.style.display = 'none'; }} />
            ) : (
              <User size={16} aria-hidden="true" />
            )}
          </div>
          <div>
            <div className="staff-name-text">{s.name}</div>
            <span className={`staff-role-badge ${roleBadgeClass(s.role)}`}>{s.role}</span>
          </div>
        </div>
      </td>
      <td>
        <div className="flex items-center gap-xs">
          <span className={`staff-attendance-dot ${isPresent ? 'staff-attendance-dot--present' : 'staff-attendance-dot--absent'}`} />
          <span className="staff-branch-text">{s.branch_name || 'N/A'}</span>
        </div>
      </td>
      <td className="staff-mobile-cell">{formatForDisplay(s.user_id || s.mobile)}</td>
      <td className="staff-joined-text">{new Date(s.created_at).toLocaleDateString()}</td>
      <td>
        <div className="staff-actions" onClick={(e) => e.stopPropagation()}>
          {isAdmin ? (
            <>
              <button className="btn-icon" onClick={() => handleMarkAttendance(s.id)} title={isPresent ? "Mark Gone" : "Mark Attendance"}>
                {isPresent ? <LogOut size={15} /> : <LogIn size={15} />}
              </button>
              <button className="btn-icon" onClick={() => navigate(`/dashboard/employee/${s.id}`, { state: { openPaySalary: true } })} title="Pay Salary">
                <Banknote size={15} />
              </button>
              <button className="btn-icon" onClick={() => navigate(`/dashboard/employee/${s.id}`)} title="View Dashboard">
                <BarChart3 size={15} />
              </button>
              <button className="btn-icon" onClick={() => { setSelectedStaff({ ...s, countryCode: s.countryCode || '+91' }); setEditStaffImage(null); setEditStaffPreview(''); setShowEditModal(true); if (userRole === 'Admin') fetchBranchAssignments(s.id); }} title="Edit Staff Member">
                <Edit2 size={15} />
              </button>
              <button className="btn-icon" onClick={() => handleResetPassword(s.id)} title="Reset Password">
                <Key size={15} />
              </button>
              <button className="btn-icon" onClick={() => onOpenSettings(s)} title="Staff Settings">
                <Settings size={15} />
              </button>
              <button className="btn-icon text-error" onClick={() => handleDelete(s.id)} title="Delete Staff Member">
                <Trash2 size={15} />
              </button>
            </>
          ) : userRole === 'Accountant' ? (
            <>
              <button className="btn-icon" onClick={() => navigate(`/dashboard/employee/${s.id}`)} title="View Dashboard">
                <BarChart3 size={15} />
              </button>
            </>
          ) : (
            <>
              <button className="btn-icon" onClick={() => handleMarkAttendance(s.id)} title={isPresent ? "Mark Gone" : "Mark Attendance"}>
                {isPresent ? <LogOut size={15} /> : <LogIn size={15} />}
              </button>
              <button className="btn-icon" onClick={() => navigate(`/dashboard/employee/${s.id}`)} title="View Dashboard">
                <BarChart3 size={15} />
              </button>
            </>
          )}
        </div>
      </td>
    </tr>
  );
});

const STAFF_ROLES = ['Front Office', 'Designer', 'Printer', 'Accountant', 'Other Staff'];

const StaffManagement = () => {
    usePageTitle('Staff Management');

    const { confirm } = useConfirm();
    const navigate = useNavigate();
    const user = auth.getUser();
    const isAdmin = user?.role === 'Admin';
    const userRole = user?.role;
    const [staff, setStaff] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showAddModal, setShowAddModal] = useState(false);
    const [showEditModal, setShowEditModal] = useState(false);
    const [selectedStaff, setSelectedStaff] = useState(null);
    const [showHolidayModal, setShowHolidayModal] = useState(false);
    const [showSettingsModal, setShowSettingsModal] = useState(false);
    const [settingsStaff, setSettingsStaff] = useState(null);
    const [newStaff, setNewStaff] = useState({ mobile: '', name: '', email: '', role: 'Other Staff', countryCode: '+91', branch_id: '', branch_ids: [], salary_type: 'Monthly', base_salary: '', daily_rate: '' });
    const [branches, setBranches] = useState([]);
    const [_error, setError] = useState('');
    const [newStaffImage, setNewStaffImage] = useState(null);
    const [newStaffPreview, setNewStaffPreview] = useState('');
    const [editStaffImage, setEditStaffImage] = useState(null);
    const [editStaffPreview, setEditStaffPreview] = useState('');
    const [cropState, setCropState] = useState(null);
    const [branchAssignments, setBranchAssignments] = useState([]);
    const [showBranchAssignModal, setShowBranchAssignModal] = useState(false);
    const [newBranchAssign, setNewBranchAssign] = useState({ branch_id: '', is_primary: false });
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [total, setTotal] = useState(0);
    const [selectedBranchFilter, setSelectedBranchFilter] = useState('');
    const [searchInput, setSearchInput] = useState('');
    const debouncedSearch = useDebounce(searchInput, 300);
    const [todayAttendance, setTodayAttendance] = useState({});

    useEffect(() => {
        fetchStaff();
        fetchBranches();
        fetchTodayAttendance();
    }, []);

    useEffect(() => {
        fetchStaff();
    }, [page, selectedBranchFilter]);

    useEffect(() => {
        setPage(1);
    }, [selectedBranchFilter]);

    useEffect(() => {
        if (!newStaffImage) {
            setNewStaffPreview('');
            return;
        }
        const url = URL.createObjectURL(newStaffImage);
        setNewStaffPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [newStaffImage]);

    useEffect(() => {
        if (editStaffImage) {
            const url = URL.createObjectURL(editStaffImage);
            setEditStaffPreview(url);
            return () => URL.revokeObjectURL(url);
        }
        if (selectedStaff?.image_url) {
            setEditStaffPreview(imgUrl(selectedStaff.image_url));
        } else {
            setEditStaffPreview('');
        }
    }, [editStaffImage, selectedStaff]);

    async function fetchBranches() {
        try {
            const response = await api.get('/branches');
            setBranches(response.data);
        } catch {
            console.error('Failed to fetch branches');
        }
    }

    async function fetchStaff() {
        try {
            setLoading(true);
            let url = `/staff?page=${page}&limit=20`;
            if (selectedBranchFilter) {
                url += `&branch_id=${selectedBranchFilter}`;
            }
            const response = await api.get(url);
            const res = response.data;
            const sortedStaff = [...res.data].sort((a, b) =>
                (a.name || '').localeCompare(b.name || '')
            );
            setStaff(sortedStaff);
            setTotal(res.total);
            setTotalPages(res.totalPages);
        } catch {
            setError('Failed to fetch staff list');
        } finally {
            setLoading(false);
        }
    }

    // validateMobile now imported from ../utils/validators

    const openCropper = (file, target) => {
        if (!file) return;
        setCropState({ file, target });
    };

    const handleCropCancel = () => {
        setCropState(null);
    };

    const handleCropComplete = (croppedFile) => {
        if (!cropState) return;
        if (cropState.target === 'newStaff') {
            setNewStaffImage(croppedFile);
        }
        if (cropState.target === 'editStaff') {
            setEditStaffImage(croppedFile);
        }
        setCropState(null);
    };

    const handleAddStaff = async (e) => {
        e.preventDefault();
        if (newStaff.mobile.length !== 10) {
            return setError('Mobile number must be exactly 10 digits');
        }
        setLoading(true);
        try {
            const formData = new FormData();
            formData.append('mobile', newStaff.mobile);
            formData.append('name', newStaff.name);
            formData.append('email', newStaff.email || '');
            formData.append('role', newStaff.role);
            formData.append('branch_id', newStaff.branch_id);
            formData.append('branch_ids', JSON.stringify([...new Set([newStaff.branch_id, ...(newStaff.branch_ids || [])].filter(Boolean).map(String))]));
            if (isAdmin) {
                formData.append('salary_type', newStaff.salary_type || 'Monthly');
                if (newStaff.salary_type === 'Monthly') {
                    formData.append('base_salary', newStaff.base_salary || 0);
                } else {
                    formData.append('daily_rate', newStaff.daily_rate || 0);
                }
            }
            if (newStaffImage) formData.append('image', newStaffImage);

            const response = await api.post('/staff', formData);
            // Optimistic UI Update - add new staff to local state
            if (response.data) {
                setStaff(prev => [...prev, response.data]);
            }
            setShowAddModal(false);
            const defaultBranchId = branches[0]?.id ? String(branches[0].id) : '';
            setNewStaff({ mobile: '', name: '', email: '', role: 'Other Staff', countryCode: '+91', branch_id: defaultBranchId, branch_ids: defaultBranchId ? [defaultBranchId] : [], salary_type: 'Monthly', base_salary: '', daily_rate: '' });
            setNewStaffImage(null);
            fetchStaff();
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to add staff');
        } finally {
            setLoading(false);
        }
    };

    const openAddStaffForm = () => {
        const defaultBranchId = branches[0]?.id ? String(branches[0].id) : '';
        setNewStaff(prev => ({ ...prev, branch_id: prev.branch_id || defaultBranchId, branch_ids: prev.branch_ids?.length ? prev.branch_ids : (defaultBranchId ? [defaultBranchId] : []) }));
        setShowAddModal(true);
    };

    const handleUpdateStaff = async (e) => {
        e.preventDefault();
        if (selectedStaff.user_id.length !== 10) {
            return setError('Mobile number must be exactly 10 digits');
        }
        setLoading(true);
        // Optimistic UI Update
        const prevStaff = [...staff];
        setStaff(prev => prev.map(s => s.id === selectedStaff.id ? { ...s, ...selectedStaff, user_id: selectedStaff.user_id } : s));
        try {
            const formData = new FormData();
            formData.append('mobile', selectedStaff.user_id);
            formData.append('name', selectedStaff.name);
            formData.append('email', selectedStaff.email || '');
            formData.append('role', selectedStaff.role);
            formData.append('branch_id', selectedStaff.branch_id || '');

            if (isAdmin) {
                formData.append('salary_type', selectedStaff.salary_type || 'Monthly');
                if (selectedStaff.salary_type === 'Monthly') {
                    formData.append('base_salary', selectedStaff.base_salary || 0);
                } else {
                    formData.append('daily_rate', selectedStaff.daily_rate || 0);
                }
            }

            if (editStaffImage) formData.append('image', editStaffImage);

            await api.put(`/staff/${selectedStaff.id}`, formData);
            setShowEditModal(false);
            setSelectedStaff(null);
            setEditStaffImage(null);
            fetchStaff();
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to update staff');
            setStaff(prevStaff);
        } finally {
            setLoading(false);
        }
    };

    const handleRemoveStaffImage = async () => {
        if (!selectedStaff) return;
        const isConfirmed = await confirm({
            title: 'Remove Photo',
            message: 'Are you sure you want to remove this staff photo?',
            confirmText: 'Remove',
            type: 'danger'
        });
        if (!isConfirmed) return;
        setLoading(true);
        try {
            await api.delete(`/staff/${selectedStaff.id}/image`);
            setEditStaffImage(null);
            setEditStaffPreview('');
            setSelectedStaff({ ...selectedStaff, image_url: null });
            fetchStaff();
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to remove staff photo');
        } finally {
            setLoading(false);
        }
    };

    const handleDeleteStaff = async (id) => {
        const isConfirmed = await confirm({
            title: 'Delete Staff Member',
            message: 'Are you sure you want to delete this staff member?\n\nThis action cannot be undone.',
            confirmText: 'Delete',
            type: 'danger'
        });
        if (!isConfirmed) return;
        
        // Optimistic UI Update
        setStaff(prev => prev.filter(s => s.id !== id));
        
        try {
            await api.delete(`/staff/${id}`);
            fetchStaff();
        } catch {
            setError('Failed to delete staff member');
            fetchStaff();
        }
    };

    const handleResetPassword = async (id) => {
        const isConfirmed = await confirm({
            title: 'Reset Password',
            message: 'Reset password to mobile number?',
            confirmText: 'Reset',
            type: 'danger'
        });
        if (!isConfirmed) return;
        try {
            await api.put(`/staff/${id}/reset-password`, {});
            toast.success('Password reset successfully!');
        } catch {
            setError('Failed to reset password');
        }
    };

    async function fetchBranchAssignments(staffId) {
        setBranchAssignments([]);
        try {
            const response = await api.get(`/staff/${staffId}/branches`);
            setBranchAssignments(response.data || []);
        } catch {
            setBranchAssignments([]);
        }
    }

    async function handleAssignBranch(staffId) {
        if (!newBranchAssign.branch_id) return;
        try {
            await api.post(`/staff/${staffId}/branches`, newBranchAssign);
            toast.success('Branch assigned');
            setShowBranchAssignModal(false);
            setNewBranchAssign({ branch_id: '', is_primary: false });
            fetchBranchAssignments(staffId);
            fetchStaff();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to assign branch');
        }
    }

    async function handleRemoveBranch(staffId, assignmentId) {
        const isConfirmed = await confirm({
            title: 'Remove Branch Assignment',
            message: 'Remove this branch assignment?',
            confirmText: 'Remove',
            type: 'danger'
        });
        if (!isConfirmed) return;
        try {
            await api.delete(`/staff/${staffId}/branches/${assignmentId}`);
            toast.success('Branch assignment removed');
            fetchBranchAssignments(staffId);
            fetchStaff();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to remove branch');
        }
    }

    async function handleSetPrimaryBranch(staffId, assignmentId) {
        try {
            await api.put(`/staff/${staffId}/branches/${assignmentId}`, { is_primary: true });
            toast.success('Primary branch updated');
            fetchBranchAssignments(staffId);
            fetchStaff();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to update primary branch');
        }
    }

    async function fetchTodayAttendance() {
        try {
            const today = new Date().toISOString().split('T')[0];
            const response = await api.get(`/cctv/attendance/summary?date=${today}`);
            const attendanceMap = {};
            response.data.staff.forEach(att => {
                attendanceMap[att.staff_id] = {
                    in_time: att.entry_time ? att.entry_time.split(' ')[1] : null,
                    out_time: att.exit_time ? att.exit_time.split(' ')[1] : null,
                    status: att.status === 'present' ? 'Present' : att.status
                };
            });
            setTodayAttendance(attendanceMap);
        } catch (err) {
            console.error('Failed to fetch today\'s attendance:', err);
        }
    }

    const handleMarkAttendance = async (staffId) => {
        const existing = todayAttendance[staffId];
        const today = new Date().toISOString().split('T')[0];
        const now = new Date().toTimeString().slice(0, 5);

        try {
            if (existing?.in_time && !existing?.out_time) {
                // Mark as gone (out_time)
                await api.post(`/staff/${staffId}/attendance`, {
                    attendance_date: today,
                    status: existing.status || 'Present',
                    gone_time: now
                });
                toast.success('Marked as gone successfully!');
                setTodayAttendance(prev => ({
                    ...prev,
                    [staffId]: { ...existing, out_time: now }
                }));
            } else {
                // Mark attendance (in_time)
                await api.post(`/staff/${staffId}/attendance`, {
                    attendance_date: today,
                    status: 'Present',
                    time: now
                });
                toast.success('Attendance marked successfully!');
                setTodayAttendance(prev => ({
                    ...prev,
                    [staffId]: { in_time: now, out_time: null, status: 'Present' }
                }));
            }
            fetchTodayAttendance();
        } catch (err) {
            toast.error('Failed to mark attendance');
            setError(err.response?.data?.message || 'Failed to mark attendance');
        }
    };

    const filteredStaff = useMemo(() => {
        if (!debouncedSearch) return staff;
        const q = debouncedSearch.toLowerCase();
        return staff.filter(s =>
            (s.name && s.name.toLowerCase().includes(q)) ||
            (s.mobile && s.mobile.includes(q)) ||
            (s.role && s.role.toLowerCase().includes(q))
        );
    }, [staff, debouncedSearch]);

    return (
        <PageContainer>
            <div className="page-header">
                <div>
                    <h1 className="section-title">Staff Management</h1>
                    <p className="section-subtitle">Add and manage printing shop team members.</p>
                </div>
            </div>

            <div className="staff-stats">
              <div className="staff-stat-card">
                <div className="staff-stat-icon staff-stat-icon--users"><Users size={18} /></div>
                <div>
                  <div className="staff-stat-value">{total}</div>
                  <div className="staff-stat-label">Total Staff</div>
                </div>
              </div>
              <div className="staff-stat-card">
                <div className="staff-stat-icon staff-stat-icon--present"><LogIn size={18} /></div>
                <div>
                  <div className="staff-stat-value">{Object.values(todayAttendance).filter(a => a.in_time && !a.out_time).length}</div>
                  <div className="staff-stat-label">Present Now</div>
                </div>
              </div>
              <div className="staff-stat-card">
                <div className="staff-stat-icon staff-stat-icon--roles"><Briefcase size={18} /></div>
                <div>
                  <div className="staff-stat-value">{new Set(staff.map(s => s.role)).size}</div>
                  <div className="staff-stat-label">Roles</div>
                </div>
              </div>
            </div>

            <div className="staff-toolbar">
                <div className="staff-search-wrap">
                    <Search className="staff-search-icon" size={16} aria-hidden="true" />
                    <label htmlFor="staff-search-input" className="sr-only">Search staff</label>
                    <input
                        id="staff-search-input"
                        type="text"
                        className="staff-search-input"
                        placeholder="Search staff by name or role\u2026"
                        value={searchInput}
                        onChange={e => setSearchInput(e.target.value)}
                    />
                </div>
                <div className="staff-toolbar-actions">
                    <label htmlFor="branch-filter-select" className="sr-only">Filter by branch</label>
                    <select
                        id="branch-filter-select"
                        className="form-select branch-filter-select"
                        value={selectedBranchFilter}
                        onChange={e => setSelectedBranchFilter(e.target.value)}
                    >
                        <option value="">All Branches</option>
                        {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                    {isAdmin && (
                        <button onClick={openAddStaffForm} className="btn btn-primary" style={{ whiteSpace: 'nowrap' }}>
                            <Plus size={18} aria-hidden="true" />
                            <span>Add Staff</span>
                        </button>
                    )}
                </div>
            </div>

            <div className="table-scroll">
                <table className="table">
                    <thead>
                        <tr>
                            <th scope="col">Staff Details</th>
                            <th scope="col">Branch</th>
                            <th scope="col">Mobile (User ID)</th>
                            <th scope="col">Joined</th>
                            <th scope="col" className="th-actions">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading && filteredStaff.length === 0 ? (
                            <tr><td colSpan={5}>
                                <div className="staff-loading">
                                    <Loader2 className="animate-spin" size={18} aria-hidden="true" /> Loading staff...
                                </div>
                            </td></tr>
                        ) : filteredStaff.length === 0 ? (
                            <tr><td colSpan={5}>
                                <div className="staff-empty">
                                    <Users size={40} />
                                    <span>No staff members found.</span>
                                </div>
                            </td></tr>
                        ) : filteredStaff.map(s => (
                            <StaffRow
                                key={s.id}
                                staff={s}
                                navigate={navigate}
                                setSelectedStaff={setSelectedStaff}
                                setShowEditModal={setShowEditModal}
                                setEditStaffImage={setEditStaffImage}
                                setEditStaffPreview={setEditStaffPreview}
                                handleDelete={handleDeleteStaff}
                                isAdmin={isAdmin}
                                userRole={userRole}
                                handleResetPassword={handleResetPassword}
                                handleMarkAttendance={handleMarkAttendance}
                                todayAttendance={todayAttendance}
                                onOpenSettings={(s) => { setSettingsStaff(s); setShowSettingsModal(true); }}
                                fetchBranchAssignments={fetchBranchAssignments}
                            />
                        ))}
                    </tbody>
                </table>
            </div>

            <Pagination page={page} totalPages={totalPages} total={total} onPageChange={setPage} />

            {showAddModal && (
                <div className="modal-backdrop" style={{ zIndex: 'var(--z-modal, 1000)' }}>
                    <div className="staff-modal-container">
                        <div className="modal-header">
                            <h2 className="modal-title">Add Staff Member</h2>
                            <button className="modal-close modal-close--static" onClick={() => setShowAddModal(false)}><X size={20} /></button>
                        </div>
                        <form onSubmit={handleAddStaff} className="staff-form-body">
                            <div className="staff-form-wrapper">
                                <div className="staff-photo-section">
                                    <div className="staff-avatar-preview-container">
                                        {newStaffPreview ? (
                                            <img src={newStaffPreview} className="staff-avatar-preview" alt="preview" />
                                        ) : (
                                            <div className="staff-avatar-placeholder">
                                                <User size={32} />
                                                <span style={{ fontSize: 11 }}>No photo</span>
                                            </div>
                                        )}
                                    </div>
                                    <div>
                                        <label htmlFor="newStaffPhoto" className="staff-photo-input-label">
                                            <Camera size={14} />
                                            <span>Choose Photo</span>
                                        </label>
                                        <input 
                                            id="newStaffPhoto" 
                                            type="file" 
                                            name="newStaffPhoto" 
                                            accept="image/*" 
                                            onChange={e => openCropper(e.target.files?.[0], 'newStaff')} 
                                            style={{ display: 'none' }}
                                        />
                                    </div>
                                </div>

                                <div className="staff-field-group">
                                    <label htmlFor="newStaffName" className="staff-label">Full Name</label>
                                    <div className="staff-input-container">
                                        <div className="staff-input-decorator"><User size={15} /></div>
                                        <input 
                                            id="newStaffName" 
                                            type="text" 
                                            name="newStaffName" 
                                            className="staff-input" 
                                            placeholder="Full Name" 
                                            value={newStaff.name} 
                                            onChange={e => setNewStaff({...newStaff, name: e.target.value})} 
                                            required 
                                        />
                                    </div>
                                </div>

                                <div className="staff-field-group">
                                    <label htmlFor="newStaffMobile" className="staff-label">Mobile Number</label>
                                    <div className="staff-input-row">
                                        <CountryCodeSelect value={newStaff.countryCode} onChange={(val) => setNewStaff({...newStaff, countryCode: val})} />
                                        <div className="staff-input-container" style={{ flex: 1 }}>
                                            <div className="staff-input-decorator"><Phone size={15} /></div>
                                            <input 
                                                id="newStaffMobile" 
                                                type="tel" 
                                                name="newStaffMobile" 
                                                className="staff-input" 
                                                placeholder="10-digit mobile" 
                                                value={newStaff.mobile} 
                                                onChange={e => setNewStaff({...newStaff, mobile: filterMobile(e.target.value)})} 
                                                required 
                                            />
                                        </div>
                                    </div>
                                </div>

                                <div className="staff-field-group">
                                    <label htmlFor="newStaffBranch" className="staff-label">Branch</label>
                                    <div className="staff-input-container">
                                        <div className="staff-input-decorator"><MapPin size={15} /></div>
                                        <BranchSelect 
                                            id="newStaffBranch" 
                                            name="newStaffBranch" 
                                            className="staff-input" 
                                            value={newStaff.branch_id} 
                                            onChange={e => {
                                                const branchId = e.target.value;
                                                setNewStaff(prev => ({ ...prev, branch_id: branchId, branch_ids: [...new Set([...(prev.branch_ids || []), branchId].filter(Boolean))] }));
                                            }}
                                            required
                                        >
                                            <option value="">Select Branch</option>
                                            {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                                        </BranchSelect>
                                    </div>
                                    <p className="staff-branch-hint">This is the primary branch. Add any other branches this staff member needs access to.</p>
                                    <div style={{ display: 'grid', gap: 8, marginTop: 8, maxHeight: 140, overflowY: 'auto' }}>
                                        {branches.filter(b => String(b.id) !== String(newStaff.branch_id)).map(branch => {
                                            const checked = (newStaff.branch_ids || []).some(id => String(id) === String(branch.id));
                                            return (
                                                <label key={branch.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                                                    <input
                                                        type="checkbox"
                                                        checked={checked}
                                                        onChange={e => setNewStaff(prev => ({
                                                            ...prev,
                                                            branch_ids: e.target.checked
                                                                ? [...new Set([...(prev.branch_ids || []), String(branch.id)])]
                                                                : (prev.branch_ids || []).filter(id => String(id) !== String(branch.id)),
                                                        }))}
                                                    />
                                                    {branch.name}
                                                </label>
                                            );
                                        })}
                                    </div>
                                </div>

                                <div className="staff-field-group">
                                    <label htmlFor="newStaffEmail" className="staff-label">Email (Optional)</label>
                                    <div className="staff-input-container">
                                        <div className="staff-input-decorator"><Mail size={15} /></div>
                                        <input
                                            id="newStaffEmail"
                                            type="email"
                                            name="newStaffEmail"
                                            className="staff-input"
                                            placeholder="staff@example.com"
                                            value={newStaff.email || ''}
                                            onChange={e => setNewStaff({ ...newStaff, email: e.target.value })}
                                        />
                                    </div>
                                </div>

                                <div className="staff-field-group">
                                    <label htmlFor="newStaffRole" className="staff-label">Role</label>
                                    <div className="staff-input-container">
                                        <div className="staff-input-decorator"><Briefcase size={15} /></div>
                                        <select 
                                            id="newStaffRole" 
                                            name="newStaffRole" 
                                            className="staff-input" 
                                            value={newStaff.role} 
                                            onChange={e => setNewStaff({...newStaff, role: e.target.value})}
                                        >
                                            {STAFF_ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                                        </select>
                                    </div>
                                </div>

                                {isAdmin && (
                                    <>
                                        <div className="staff-field-group">
                                            <label htmlFor="newStaffSalaryType" className="staff-label">Salary Type</label>
                                            <div className="staff-input-container">
                                                <div className="staff-input-decorator"><DollarSign size={15} /></div>
                                                <select 
                                                    id="newStaffSalaryType" 
                                                    name="newStaffSalaryType" 
                                                    className="staff-input" 
                                                    value={newStaff.salary_type} 
                                                    onChange={e => setNewStaff({...newStaff, salary_type: e.target.value})}
                                                >
                                                    <option value="Monthly">Monthly</option>
                                                    <option value="Daily">Daily</option>
                                                </select>
                                            </div>
                                        </div>

                                        {newStaff.salary_type === 'Monthly' ? (
                                            <div className="staff-field-group">
                                                <label htmlFor="newStaffSalary" className="staff-label">Base Salary (₹)</label>
                                                <div className="staff-input-container">
                                                    <div className="staff-input-decorator"><DollarSign size={15} /></div>
                                                    <input 
                                                        id="newStaffSalary" 
                                                        type="number" 
                                                        name="newStaffSalary" 
                                                        className="staff-input" 
                                                        placeholder="0" 
                                                        min="0" 
                                                        value={newStaff.base_salary} 
                                                        onChange={e => setNewStaff({...newStaff, base_salary: e.target.value})} 
                                                    />
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="staff-field-group">
                                                <label htmlFor="newStaffDailyRate" className="staff-label">Daily Rate (₹)</label>
                                                <div className="staff-input-container">
                                                    <div className="staff-input-decorator"><DollarSign size={15} /></div>
                                                    <input 
                                                        id="newStaffDailyRate" 
                                                        type="number" 
                                                        name="newStaffDailyRate" 
                                                        className="staff-input" 
                                                        placeholder="0" 
                                                        min="0" 
                                                        value={newStaff.daily_rate} 
                                                        onChange={e => setNewStaff({...newStaff, daily_rate: e.target.value})} 
                                                    />
                                                </div>
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>

                            <div className="staff-form-footer">
                                <button type="button" onClick={() => setShowAddModal(false)} className="btn btn-ghost btn--full">
                                    Cancel
                                </button>
                                <button type="submit" disabled={loading} className="btn btn-primary btn--full">
                                    {loading ? <Loader2 size={16} className="animate-spin" /> : 'Create Account'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {showEditModal && selectedStaff && (
                <div className="modal-backdrop" style={{ zIndex: 'var(--z-modal, 1000)' }}>
                    <div className="staff-modal-container">
                        <div className="modal-header">
                            <h2 className="modal-title">Edit Staff Member</h2>
                            <button className="modal-close modal-close--static" onClick={() => setShowEditModal(false)}><X size={20} /></button>
                        </div>
                        <form onSubmit={handleUpdateStaff} className="staff-form-body">
                            <div className="staff-form-wrapper">
                                <div className="staff-photo-section">
                                    <div className="staff-avatar-preview-container">
                                        {editStaffPreview ? (
                                            <img src={editStaffPreview} className="staff-avatar-preview" alt="Preview" />
                                        ) : (
                                            <div className="staff-avatar-placeholder">
                                                <User size={32} />
                                                <span style={{ fontSize: 11 }}>No photo</span>
                                            </div>
                                        )}
                                    </div>
                                    <div style={{ display: 'flex', gap: 8 }}>
                                        <label htmlFor="editStaffPhoto" className="staff-photo-input-label">
                                            <Camera size={14} />
                                            <span>Change Photo</span>
                                        </label>
                                        <input 
                                            id="editStaffPhoto" 
                                            type="file" 
                                            name="editStaffPhoto" 
                                            accept="image/*" 
                                            onChange={e => openCropper(e.target.files?.[0], 'editStaff')} 
                                            style={{ display: 'none' }}
                                        />
                                        {(editStaffImage || selectedStaff?.image_url) && (
                                            <button 
                                                type="button" 
                                                className="btn btn-ghost text-error" 
                                                style={{ padding: '4px 12px', fontSize: 12, height: 32, borderRadius: 8 }} 
                                                onClick={handleRemoveStaffImage}
                                            >
                                                Remove
                                            </button>
                                        )}
                                    </div>
                                </div>

                                <div className="staff-field-group">
                                    <label htmlFor="editStaffName" className="staff-label">Full Name</label>
                                    <div className="staff-input-container">
                                        <div className="staff-input-decorator"><User size={15} /></div>
                                        <input 
                                            id="editStaffName" 
                                            type="text" 
                                            name="editStaffName" 
                                            className="staff-input" 
                                            value={selectedStaff.name} 
                                            onChange={e => setSelectedStaff({...selectedStaff, name: e.target.value})} 
                                            required 
                                        />
                                    </div>
                                </div>

                                <div className="staff-field-group">
                                    <label htmlFor="editStaffMobile" className="staff-label">Mobile Number</label>
                                    <div className="staff-input-row">
                                        <CountryCodeSelect value={selectedStaff?.countryCode || '+91'} onChange={(val) => setSelectedStaff({...selectedStaff, countryCode: val})} />
                                        <div className="staff-input-container" style={{ flex: 1 }}>
                                            <div className="staff-input-decorator"><Phone size={15} /></div>
                                            <input 
                                                id="editStaffMobile" 
                                                type="tel" 
                                                name="editStaffMobile" 
                                                className="staff-input" 
                                                value={selectedStaff.user_id} 
                                                onChange={e => setSelectedStaff({...selectedStaff, user_id: filterMobile(e.target.value)})} 
                                                required 
                                            />
                                        </div>
                                    </div>
                                </div>

                                <div className="staff-field-group">
                                    <label htmlFor="editStaffEmail" className="staff-label">Email (Optional)</label>
                                    <div className="staff-input-container">
                                        <div className="staff-input-decorator"><Mail size={15} /></div>
                                        <input
                                            id="editStaffEmail"
                                            type="email"
                                            name="editStaffEmail"
                                            className="staff-input"
                                            placeholder="staff@example.com"
                                            value={selectedStaff.email || ''}
                                            onChange={e => setSelectedStaff({ ...selectedStaff, email: e.target.value })}
                                        />
                                    </div>
                                </div>

                                <div className="staff-field-group">
                                    <label htmlFor="editStaffBranch" className="staff-label">Branch</label>
                                    <div className="staff-input-container">
                                        <div className="staff-input-decorator"><MapPin size={15} /></div>
                                        <BranchSelect 
                                            id="editStaffBranch" 
                                            name="editStaffBranch" 
                                            className="staff-input" 
                                            value={selectedStaff.branch_id || ''} 
                                            onChange={e => setSelectedStaff({...selectedStaff, branch_id: e.target.value})}
                                        >
                                            <option value="">Select Branch</option>
                                            {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                                        </BranchSelect>
                                    </div>
                                </div>

                                <div className="staff-field-group">
                                    <label htmlFor="editStaffRole" className="staff-label">Role</label>
                                    <div className="staff-input-container">
                                        <div className="staff-input-decorator"><Briefcase size={15} /></div>
                                        <select 
                                            id="editStaffRole" 
                                            name="editStaffRole" 
                                            className="staff-input" 
                                            value={selectedStaff.role} 
                                            onChange={e => setSelectedStaff({...selectedStaff, role: e.target.value})}
                                        >
                                            {STAFF_ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                                        </select>
                                    </div>
                                </div>

                                {isAdmin && (
                                    <>
                                        <div className="staff-field-group">
                                            <label htmlFor="editStaffSalaryType" className="staff-label">Salary Type</label>
                                            <div className="staff-input-container">
                                                <div className="staff-input-decorator"><DollarSign size={15} /></div>
                                                <select 
                                                    id="editStaffSalaryType" 
                                                    name="editStaffSalaryType" 
                                                    className="staff-input" 
                                                    value={selectedStaff.salary_type || 'Monthly'} 
                                                    onChange={e => setSelectedStaff({...selectedStaff, salary_type: e.target.value})}
                                                >
                                                    <option value="Monthly">Monthly</option>
                                                    <option value="Daily">Daily</option>
                                                </select>
                                            </div>
                                        </div>

                                        {(selectedStaff.salary_type || 'Monthly') === 'Monthly' ? (
                                            <div className="staff-field-group">
                                                <label htmlFor="editStaffSalary" className="staff-label">Base Salary (₹)</label>
                                                <div className="staff-input-container">
                                                    <div className="staff-input-decorator"><DollarSign size={15} /></div>
                                                    <input 
                                                        id="editStaffSalary" 
                                                        type="number" 
                                                        name="editStaffSalary" 
                                                        className="staff-input" 
                                                        min="0" 
                                                        value={selectedStaff.base_salary || ''} 
                                                        onChange={e => setSelectedStaff({...selectedStaff, base_salary: e.target.value})} 
                                                    />
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="staff-field-group">
                                                <label htmlFor="editStaffDailyRate" className="staff-label">Daily Rate (₹)</label>
                                                <div className="staff-input-container">
                                                    <div className="staff-input-decorator"><DollarSign size={15} /></div>
                                                    <input 
                                                        id="editStaffDailyRate" 
                                                        type="number" 
                                                        name="editStaffDailyRate" 
                                                        className="staff-input" 
                                                        min="0" 
                                                        value={selectedStaff.daily_rate || ''} 
                                                        onChange={e => setSelectedStaff({...selectedStaff, daily_rate: e.target.value})} 
                                                    />
                                                </div>
                                            </div>
                                        )}
                                    </>
                                )}

                                {/* Multi-Branch Assignments */}
                                {user?.role === 'Admin' && (
                                    <div className="staff-branch-section">
                                        <label className="staff-label"><Building2 size={14} /> Branch Assignments</label>
                                        <p className="staff-branch-hint">
                                            Staff can access multiple branches. One branch is designated as primary.
                                        </p>
                                        {branchAssignments.length > 0 ? (
                                            <div className="staff-branch-list">
                                                {branchAssignments.map(ba => (
                                                    <div key={ba.id} className={`staff-branch-chip ${ba.is_primary ? 'staff-branch-chip--primary' : 'staff-branch-chip--assigned'}`}>
                                                        <span className="staff-branch-chip-label">{ba.branch_name}</span>
                                                        {ba.is_primary && (
                                                            <span className="staff-branch-chip-badge">Primary</span>
                                                        )}
                                                        <span className="staff-branch-chip-actions">
                                                            {ba.id && !ba.is_primary && (
                                                                <button
                                                                    type="button"
                                                                    className="btn-icon-nano text-accent"
                                                                    onClick={() => handleSetPrimaryBranch(selectedStaff.id, ba.id)}
                                                                    title="Set as primary branch"
                                                                >
                                                                    <Star size={10} />
                                                                </button>
                                                            )}
                                                            {ba.id && <button
                                                                type="button"
                                                                className="btn-icon-nano text-error"
                                                                onClick={() => handleRemoveBranch(selectedStaff.id, ba.id)}
                                                                title="Remove branch assignment"
                                                            >
                                                                <X size={10} />
                                                            </button>}
                                                        </span>
                                                    </div>
                                                ))}
                                            </div>
                                        ) : (
                                            <p className="staff-branch-empty">No additional branch assignments for this staff member.</p>
                                        )}
                                        <button
                                            type="button"
                                            className="btn btn-secondary btn-sm staff-branch-manage-btn"
                                            onClick={() => { fetchBranchAssignments(selectedStaff.id); setShowBranchAssignModal(true); }}
                                        >
                                            <Plus size={14} /> Manage Branch Assignments
                                        </button>
                                    </div>
                                )}
                            </div>

                            <div className="staff-form-footer">
                                <button type="button" onClick={() => setShowEditModal(false)} className="btn btn-ghost btn--full">
                                    Cancel
                                </button>
                                <button type="submit" disabled={loading} className="btn btn-primary btn--full">
                                    {loading ? <Loader2 size={16} className="animate-spin" /> : 'Update Details'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {showBranchAssignModal && selectedStaff && (
                <div className="modal-backdrop">
                    <div className="modal staff-ba-modal">
                        <div className="modal-header">
                            <h2 className="modal-title">Assign Branch: {selectedStaff.name}</h2>
                            <button className="modal-close modal-close--static" onClick={() => setShowBranchAssignModal(false)}><X size={20} /></button>
                        </div>
                        <div className="staff-ba-modal-body">
                            <p className="staff-ba-modal-desc">
                                Select a branch to assign this staff member to. Staff will have access to all assigned branches.
                            </p>
                            <div className="staff-ba-field">
                                <label className="label">Branch</label>
                                <select
                                    className="input-field"
                                    value={newBranchAssign.branch_id}
                                    onChange={(e) => setNewBranchAssign({ ...newBranchAssign, branch_id: e.target.value })}
                                >
                                    <option value="">Select Branch</option>
                                    {branches
                                        .filter(b => !branchAssignments.find(ba => String(ba.branch_id) === String(b.id)))
                                        .map(b => <option key={b.id} value={b.id}>{b.name}</option>)
                                    }
                                </select>
                            </div>
                            <label className="staff-ba-checkbox">
                                <input
                                    type="checkbox"
                                    checked={newBranchAssign.is_primary}
                                    onChange={(e) => setNewBranchAssign({ ...newBranchAssign, is_primary: e.target.checked })}
                                />
                                Set as primary branch
                            </label>
                            <div className="staff-ba-footer">
                                <button type="button" className="btn btn-ghost" onClick={() => setShowBranchAssignModal(false)}>Cancel</button>
                                <button type="button" className="btn btn-primary" onClick={() => handleAssignBranch(selectedStaff.id)} disabled={!newBranchAssign.branch_id}>
                                    Assign Branch
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {showHolidayModal && (
                <div className="modal-backdrop">
                    <div className="modal" style={{ padding: 0 }}>
                        <button className="modal-close" onClick={() => setShowHolidayModal(false)}><X size={22} /></button>
                        <HolidayCalendar onSuccess={() => setShowHolidayModal(false)} />
                    </div>
                </div>
            )}

            <ImageCropModal file={cropState?.file} title="Crop Photo" onCancel={handleCropCancel} onComplete={handleCropComplete} />

            {showSettingsModal && settingsStaff && (
                <StaffSettingsModal
                    staff={settingsStaff}
                    onClose={() => { setShowSettingsModal(false); setSettingsStaff(null); }}
                    onUpdate={(updatedStaff) => {
                        setStaff(prev => prev.map(s => s.id === updatedStaff.id ? updatedStaff : s));
                        fetchStaff();
                    }}
                />
            )}
        </PageContainer>
    );
};

const StaffSettingsModal = ({ staff, onClose, onUpdate }) => {
    const [loading, setLoading] = useState(false);
    const [settings, setSettings] = useState(() => {
        try {
            return staff.settings ? (typeof staff.settings === 'string' ? JSON.parse(staff.settings) : staff.settings) : {
                sidebar: {
                    dashboard: true,
                    customers: true,
                    billing: true,
                    jobs: true,
                    inventory: true,
                    expenses: true,
                    reports: true
                }
            };
        } catch {
            return { sidebar: { dashboard: true, customers: true, billing: true, jobs: true, inventory: true, expenses: true, reports: true } };
        }
    });

    const sidebarOptions = [
        { key: 'dashboard', label: 'Dashboard' },
        { key: 'customers', label: 'Customers' },
        { key: 'billing', label: 'Billing' },
        { key: 'jobs', label: 'Orders & Jobs' },
        { key: 'inventory', label: 'Inventory' },
        { key: 'operations', label: 'Operations' },
        { key: 'finance', label: 'Finance' },
        { key: 'manage', label: 'Management' },
        { key: 'reports', label: 'Reports' },
        { key: 'internal', label: 'Internal Books' },
    ];

    const handleSave = async () => {
        setLoading(true);
        try {
            const response = await api.put(`/staff/${staff.id}`, { settings });
            toast.success('Staff settings updated');
            onUpdate(response.data);
            onClose();
        } catch {
            toast.error('Failed to update settings');
        } finally {
            setLoading(false);
        }
    };

    const toggleSidebar = (key) => {
        setSettings(prev => ({
            ...prev,
            sidebar: {
                ...prev.sidebar,
                [key]: !prev.sidebar[key]
            }
        }));
    };

    return (
        <div className="modal-backdrop">
            <div className="modal" style={{ width: '100%', maxWidth: 640 }}>
                <div className="modal-header">
                    <h2 className="modal-title">Settings: {staff.name}</h2>
                    <button className="modal-close modal-close--static" onClick={onClose}><X size={22} /></button>
                </div>

                <div className="modal-body" style={{ padding: '8px 24px 24px' }}>
                    <p className="section-subtitle" style={{ margin: '0 0 20px' }}>Configure permissions and preferences for this staff member.</p>

                    <h3 className="label" style={{ marginBottom: 12 }}>Sidebar Visibility</h3>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
                        {sidebarOptions.map(opt => (
                            <label
                                key={opt.key}
                                className="row items-center"
                                style={{ cursor: 'pointer', gap: 12, padding: '12px 16px', minHeight: 48, border: '1px solid var(--border)', borderRadius: 10, background: 'var(--surface)' }}
                            >
                                <input
                                    type="checkbox"
                                    checked={!!settings.sidebar?.[opt.key]}
                                    onChange={() => toggleSidebar(opt.key)}
                                    style={{ width: 16, height: 16, flexShrink: 0 }}
                                />
                                <span style={{ fontSize: 14, fontWeight: 500 }}>{opt.label}</span>
                            </label>
                        ))}
                    </div>

                    <button className="btn btn-primary btn--full" style={{ marginTop: 24 }} onClick={handleSave} disabled={loading}>
                        {loading ? <Loader2 size={18} className="animate-spin" /> : 'Save Settings'}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default StaffManagement;
