import { useSEO } from '../hooks/useSEO';
import React, {useEffect, useState, useRef, useMemo} from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { ArrowLeft, Briefcase, IndianRupee, User, Clock, AlertCircle, Loader2, CheckCircle, Phone, Mail, MapPin, Building, Edit3, UserX, ShieldCheck, X, Calendar } from 'lucide-react';
import auth from '../services/auth';
import api from '../services/api';
import logger from '../utils/logger';
import { serverToday, serverThisMonth } from '../services/serverTime';
import { useOptimistic } from '../hooks/useOptimistic';
import SecureImage from '../components/SecureImage';
import toast from 'react-hot-toast';
import './EmployeeDetail.css';
import PageContainer from '../components/ui/PageContainer';

const formatRole = (role) => {
    if (!role) return '—';
    return role.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
};

const WhatsAppIcon = () => (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" style={{ verticalAlign: 'middle' }}>
        <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946C.06 5.348 5.397.01 12.008.01c3.202.001 6.212 1.246 8.477 3.514 2.266 2.268 3.507 5.28 3.505 8.484-.004 6.657-5.34 11.997-11.953 11.997-2.005-.001-3.973-.502-5.717-1.458L0 24zm6.59-4.846c1.6.95 3.167 1.465 4.767 1.465 5.482 0 9.94-4.46 9.943-9.94.002-2.654-1.03-5.15-2.906-7.03C16.571 1.77 14.073.74 11.42.745 5.937.745 1.48 5.2 1.477 10.682c-.001 1.761.464 3.479 1.348 5.025l-1.008 3.684 3.774-.99.033.023zm11.758-5.32c-.312-.156-1.85-.913-2.136-1.018-.286-.104-.495-.156-.703.156-.208.312-.806.913-1.018 1.147-.213.234-.427.26-.739.104-.312-.156-1.316-.486-2.507-1.548-.927-.827-1.553-1.85-1.735-2.16-.182-.312-.02-.48.136-.635.14-.14.312-.363.468-.545.156-.182.208-.312.312-.52.104-.208.052-.39-.026-.545-.078-.156-.703-1.693-.963-2.317-.253-.61-.51-.527-.703-.537-.182-.01-.39-.01-.6-.01-.208 0-.546.078-.832.39-.286.312-1.092 1.066-1.092 2.6s1.118 3.018 1.274 3.226c.156.208 2.2 3.36 5.33 4.716.744.322 1.326.515 1.777.658.747.237 1.427.204 1.967.124.6-.09 1.85-.756 2.11-1.455.26-.7 2.6-2.57 2.288-2.726z" />
    </svg>
);

const formatDate = (dateStr) => {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short' });
};

const createIdempotencyKey = () => (typeof crypto !== 'undefined' && crypto.randomUUID
    ? `salary-${crypto.randomUUID()}`
    : `salary-${Date.now()}-${Math.random().toString(36).slice(2)}`);

const toLocalDateKey = (value) => {
    if (!value) return '';
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
        return typeof value === 'string' ? value.slice(0, 10) : '';
    }
    const pad = (n) => String(n).padStart(2, '0');
    return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
};

const normalizeTimeDisplay = (value) => {
    if (!value) return '';
    if (typeof value === 'string') {
        if (/^\d{2}:\d{2}(:\d{2})?$/.test(value)) return value.slice(0, 5);
        const parsed = new Date(value);
        if (!Number.isNaN(parsed.getTime())) return parsed.toTimeString().slice(0, 5);
        return value.slice(0, 5);
    }
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toTimeString().slice(0, 5);
    return '';
};

const getInTime = (record) => normalizeTimeDisplay(record?.in_time || record?.time);
const getOutTime = (record) => normalizeTimeDisplay(record?.out_time || record?.gone_time);

const EmployeeDetail = () => {
    useSEO('Employee Detail');

    const { staffId } = useParams();
    const navigate = useNavigate();
    const [employee, setEmployee] = useState(null);
    const [workHistory, setWorkHistory] = useState([]);
    const [salaryInfo, setSalaryInfo] = useState(null);
    const { data: attendance, setData: setAttendance, optimisticUpdate } = useOptimistic([]);
    // Track if attendance is already marked today
    const [attendanceMarkedToday, setAttendanceMarkedToday] = useState(false);
    const [todayStatus, setTodayStatus] = useState(null);
    const [salaryCalculation, setSalaryCalculation] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [activeTab, setActiveTab] = useState('attendance'); // work, attendance, salary
    const [showPaySalaryModal, setShowPaySalaryModal] = useState(false);
    const [currentMonth, setCurrentMonth] = useState(serverThisMonth());
    const [attendanceError, setAttendanceError] = useState('');
    const [salaryCalculationError, setSalaryCalculationError] = useState('');
    // Attendance marking modal state
    const [showAttendanceModal, setShowAttendanceModal] = useState(false);
    const [attendanceForm, setAttendanceForm] = useState({
        status: 'Present',
        time: '09:00',
        gone_time: '',
        notes: ''
    });
    const [attendanceSubmitError, setAttendanceSubmitError] = useState('');
    const [confirmDialog, setConfirmDialog] = useState({
        show: false,
        title: '',
        message: '',
        onConfirm: null,
        type: 'confirm' // 'confirm' or 'alert'
    });

    // Attendance marking submit handler
    const handleAttendanceSubmit = async (e) => {
        e.preventDefault();
        setAttendanceSubmitError('');
        
        // Only Admin can mark Holiday
        if (attendanceForm.status === 'Holiday' && !['Admin'].includes(auth.getUser()?.role)) {
            setAttendanceSubmitError('Only Admin can mark holidays.');
            return;
        }
        // Require time for Present/Half Day
        if ((attendanceForm.status === 'Present' || attendanceForm.status === 'Half Day') && !attendanceForm.time) {
            setAttendanceSubmitError('Please enter time for Present/Half Day.');
            return;
        }
        // Only allowed roles can mark attendance
        const allowedRoles = ['Admin', 'Accountant', 'Front Office', 'front office'];
        if (!allowedRoles.includes(auth.getUser()?.role)) {
            setAttendanceSubmitError('Only Admin/Accountant/Front Office can record attendance');
            return;
        }

        const today = serverToday();
        const newRecord = {
            id: Date.now(), // temporary id
            attendance_date: today,
            status: attendanceForm.status,
            notes: attendanceForm.notes,
            time: attendanceForm.status === 'Present' || attendanceForm.status === 'Half Day' ? attendanceForm.time : undefined,
            gone_time: attendanceForm.status === 'Present' || attendanceForm.status === 'Half Day' ? (attendanceForm.gone_time || undefined) : undefined,
            in_time: attendanceForm.status === 'Present' || attendanceForm.status === 'Half Day' ? attendanceForm.time : undefined,
            out_time: attendanceForm.status === 'Present' || attendanceForm.status === 'Half Day' ? (attendanceForm.gone_time || undefined) : undefined,
            _optimistic: true
        };

        optimisticUpdate({
            updateFn: (prev) => {
                // Remove existing today's record if any, and add new one
                const filtered = prev.filter(a => {
                    const attDate = toLocalDateKey(a.attendance_date);
                    return attDate !== today;
                });
                return [newRecord, ...filtered];
            },
                serverFn: async () => {
                const payload = {
                    attendance_date: today,
                    status: attendanceForm.status,
                    notes: attendanceForm.notes,
                    time: newRecord.time,
                    gone_time: newRecord.gone_time
                };
                await api.post(`/staff/${staffId}/attendance`, payload);
                // Broadcast an update so other pages (Daily Report) can refresh in realtime
                try { localStorage.setItem('attendance:updated', String(Date.now())); } catch {}
                setShowAttendanceModal(false);
                setAttendanceForm({ status: 'Present', time: '09:00', gone_time: '', notes: '' });
                fetchAttendanceData(); // Refresh to get real ID and update salary calc
                return (prev) => prev.map(a => a.id === newRecord.id ? { ...a, _optimistic: false } : a);
            },
            rollbackFn: (prev) => prev.filter(a => a.id !== newRecord.id),
            successMsg: 'Attendance marked',
            errorMsg: 'Failed to mark attendance'
        });
        // Reflect quickly in header/actions and local list so UI updates without refresh
        setAttendance(prev => {
            const filtered = prev.filter(a => toLocalDateKey(a.attendance_date) !== today);
            return [newRecord, ...filtered];
        });
        setAttendanceMarkedToday(true);
        // Close modal and reset form immediately so header updates are visible
        setShowAttendanceModal(false);
        setAttendanceForm({ status: 'Present', time: '09:00', gone_time: '', notes: '' });
        setTodayStatus(attendanceForm.status);
    };
    const [salaryForm, setSalaryForm] = useState({
        payment_amount: '',
        payment_method: 'Cash',
        reference_number: '',
        notes: '',
        payment_date: serverToday()
    });
    const [submitting, setSubmitting] = useState(false);
    const [editMode, setEditMode] = useState(false);
    const [editData, setEditData] = useState({});
    const [saving, setSaving] = useState(false);
    const [branches, setBranches] = useState([]);

    const user = auth.getUser();
    const canEdit = user && (user.role === 'Admin' || user.id === employee?.id);
    const isAdmin = user?.role === 'Admin';

    const lastFetchedRef = useRef({ staffId: null, currentMonth: null });

    const location = useLocation();

    const handleBackClick = () => {
        if (location.state?.from === 'expense-manager') {
            navigate('/dashboard/expenses?tab=staff');
        } else {
            navigate('/dashboard/staff');
        }
    };

    useEffect(() => {
        if (lastFetchedRef.current.staffId === staffId && lastFetchedRef.current.currentMonth === currentMonth) {
            return;
        }
        lastFetchedRef.current = { staffId, currentMonth };
        fetchEmployeeData();
        fetchAttendanceData();
        fetchSalaryCalculation();
        fetchBranches();
    }, [staffId, currentMonth]);

    useEffect(() => {
        if (location.state?.openPaySalary) {
            setShowPaySalaryModal(true);
        }
    }, [location.state]);

    async function fetchBranches() {
        try {
            const res = await api.get('/branches');
            setBranches(res.data);
        } catch {
            console.error('Failed to fetch branches');
        }
    }

    async function fetchEmployeeData() {
        try {
            setLoading(true);
            const [workRes, salaryRes] = await Promise.all([
                api.get(`/staff/${staffId}/work-history`),
                api.get(`/staff/${staffId}/salary-info`)
            ]);
            setWorkHistory(Array.isArray(workRes.data) ? workRes.data : (workRes.data?.data || []));
            setSalaryInfo(salaryRes.data);
            setEmployee(salaryRes.data.staff);

            setSalaryForm(prev => ({
                ...prev,
                payment_date: serverToday(),
            }));
        } catch (err) {
            console.error('Error fetching employee data:', err);
            setError('Failed to fetch employee data: ' + (err.response?.data?.message || err.message));
        } finally {
            setLoading(false);
        }
    }

    async function fetchAttendanceData() {
        try {
            setAttendanceError('');
            const response = await api.get(`/staff/${staffId}/attendance/${currentMonth}`);
            logger.info('Attendance loaded');
            setAttendance(response.data.attendance || []);
            // Check if attendance is already marked today
            const today = serverToday();
            const found = (response.data.attendance || []).find(a => {
                const attDate = toLocalDateKey(a.attendance_date);
                return attDate === today;
            });
            setAttendanceMarkedToday(!!found);
            setTodayStatus(found ? found.status : null);
        } catch (err) {
            console.error('Error fetching attendance:', err);
            setAttendanceError(`Failed to load attendance: ${err.response?.data?.message || err.message}`);
            setAttendance([]);
        }
    }

    // Helper: today's attendance record (if any)
    const todayRecord = attendance.find(a => {
        const attDate = toLocalDateKey(a.attendance_date);
        return attDate === serverToday();
    });

    // Today's displayed in/out times (normalized)
    const _todayInTime = getInTime(todayRecord);
    const _todayOutTime = getOutTime(todayRecord);

    // Quick mark gone time now (optimistic)
    const markGoneNow = async () => {
        if (!todayRecord || !['Present', 'Half Day'].includes(todayRecord.status)) {
            setAttendanceSubmitError('Cannot mark gone time: no present/half-day record found for today');
            return;
        }
        const now = new Date().toTimeString().slice(0, 5);
        const currentInTime = getInTime(todayRecord);
        const newRecord = {
            id: Date.now(),
            attendance_date: serverToday(),
            status: todayRecord.status,
            notes: todayRecord.notes || '',
            time: currentInTime || undefined,
            gone_time: now,
            in_time: currentInTime || undefined,
            out_time: now,
            _optimistic: true
        };

        optimisticUpdate({
            updateFn: (prev) => {
                const filtered = prev.filter(a => {
                    const attDate = toLocalDateKey(a.attendance_date);
                    return attDate !== serverToday();
                });
                const _todayInTime = getInTime(todayRecord);
                const _todayOutTime = getOutTime(todayRecord);
                return [newRecord, ...filtered];
            },
            serverFn: async () => {
                const payload = {
                    attendance_date: serverToday(),
                    status: todayRecord.status,
                    notes: newRecord.notes,
                    time: newRecord.time,
                    gone_time: newRecord.gone_time
                };
                await api.post(`/staff/${staffId}/attendance`, payload);
                // Notify other pages to refresh
                try { localStorage.setItem('attendance:updated', String(Date.now())); } catch {}
                fetchAttendanceData();
                return (prev) => prev.map(a => a.id === newRecord.id ? { ...a, _optimistic: false } : a);
            },
            successMsg: 'Gone time recorded',
            errorMsg: 'Failed to record gone time',
            rollbackFn: (prev) => prev.filter(a => a.id !== newRecord.id)
        });
        // Mark attendance as present for today immediately so header updates
        const todayKey = serverToday();
        setAttendance(prev => {
            const filtered = prev.filter(a => toLocalDateKey(a.attendance_date) !== todayKey);
            return [newRecord, ...filtered];
        });
        setAttendanceMarkedToday(true);
        setTodayStatus(todayRecord.status || 'Present');
    };

    async function fetchSalaryCalculation() {
        try {
            setSalaryCalculationError('');
            const response = await api.get(`/staff/${staffId}/salary-calculation/${currentMonth}`);
            logger.info('Salary calculated');
            setSalaryCalculation(response.data);
        } catch (err) {
            console.error('Error calculating salary:', err);
            setSalaryCalculationError(`Failed to calculate salary: ${err.response?.data?.message || err.message}`);
            setSalaryCalculation(null);
        }
    }

    const handlePaySalary = async (e) => {
        e.preventDefault();
        if (!salaryForm.payment_amount || Number(salaryForm.payment_amount) <= 0) {
            setError('Payment amount must be greater than 0');
            return;
        }

        setConfirmDialog({
            show: true,
            title: 'Confirm Salary Payment',
            message: (
                <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: 14, color: 'var(--muted)', marginBottom: 8 }}>Paying to</div>
                    <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--text)', marginBottom: 20 }}>{employee?.name}</div>

                    <div style={{
                        background: 'var(--bg-2)',
                        padding: '16px',
                        borderRadius: 16,
                        border: '1px solid var(--border)',
                        marginBottom: 24
                    }}>
                        <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 4 }}>Amount</div>
                        <div style={{ fontSize: 32, fontWeight: 900, color: 'var(--accent)' }}>
                            ₹{Number(salaryForm.payment_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: 13, textAlign: 'left' }}>
                        <div style={{ background: 'var(--surface-2)', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border)' }}>
                            <div style={{ color: 'var(--muted)', fontSize: 11, marginBottom: 2 }}>Method</div>
                            <div style={{ fontWeight: 600 }}>{salaryForm.payment_method}</div>
                        </div>
                        <div style={{ background: 'var(--surface-2)', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border)' }}>
                            <div style={{ color: 'var(--muted)', fontSize: 11, marginBottom: 2 }}>Date</div>
                            <div style={{ fontWeight: 600 }}>{new Date(salaryForm.payment_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</div>
                        </div>
                    </div>
                </div>
            ),
            type: 'confirm',
            onConfirm: async () => {
                try {
                    setSubmitting(true);
                    const payload = {
                        base_salary: salaryInfo?.staff?.base_salary || 0,
                        bonus: 0,
                        deduction: 0,
                        payment_month: currentMonth + '-01',
                        ...salaryForm
                    };
                    const idempotencyKey = createIdempotencyKey();
                    await api.post(`/staff/${staffId}/pay-salary`, {
                        ...payload,
                        idempotency_key: idempotencyKey
                    }, {
                        headers: { 'Idempotency-Key': idempotencyKey }
                    });
                    setShowPaySalaryModal(false);
                    fetchEmployeeData();
                    // Show success alert
                    setConfirmDialog({
                        show: true,
                        title: 'Payment Successful',
                        message: (
                            <div style={{ textAlign: 'center' }}>
                                <div style={{ color: 'var(--success)', fontWeight: 700, fontSize: 16, marginBottom: 8 }}>Transaction Recorded</div>
                                <div style={{ fontSize: 13, color: 'var(--muted)' }}>The staff balance and payment history have been updated successfully.</div>
                            </div>
                        ),
                        type: 'alert'
                    });
                } catch (err) {
                    setError(err.response?.data?.message || 'Failed to record payment');
                } finally {
                    setSubmitting(false);
                }
            }
        });
    };

    const handleSaveProfile = async () => {
        setSaving(true);
        try {
            await api.put(`/staff/${staffId}`, editData);
            setEmployee(prev => ({ ...prev, ...editData }));
            setEditMode(false);
            toast.success('Profile updated');
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to save');
        } finally {
            setSaving(false);
        }
    };

    const handleDeactivate = () => {
        toast('Deactivation feature not yet implemented');
    };

    const enterEditMode = () => {
        setEditData({
            name: employee.name || '',
            mobile: employee.user_id || '',
            role: employee.role || '',
            branch_id: employee.branch_id || '',
            email: '',
            address: ''
        });
        setEditMode(true);
    };

    const salaryTotal = useMemo(() => (salaryInfo?.staff?.base_salary || 0), [salaryInfo]);
    const pendingPayment = useMemo(() => {
        return salaryTotal - (salaryInfo?.recentPayments?.reduce((sum, p) => sum + Number(p.payment_amount), 0) || 0);
    }, [salaryTotal, salaryInfo]);

    if (loading) {
        return (
            <div className="flex items-center justify-center h-screen">
                <Loader2 className="w-8 h-8 animate-spin" />
            </div>
        );
    }

    if (!employee) {
        return (
            <div className="p-6">
                <button onClick={handleBackClick} className="flex items-center gap-2 text-accent mb-6">
                    <ArrowLeft size={20} /> Back
                </button>
                {error ? (
                    <div className="text-center text-red-500">{error}</div>
                ) : (
                    <div className="text-center text-red-500">Employee not found</div>
                )}
            </div>
        );
    }

    return (
        <PageContainer>
            <div className="employee-detail__container">
                <button onClick={handleBackClick} className="employee-detail__back">
                    <ArrowLeft size={18} /> Back to Staff
                </button>

                {error && (
                    <div className="employee-detail__alert">
                        <AlertCircle className="employee-detail__alert-icon" />
                        <p className="employee-detail__alert-text">{error}</p>
                    </div>
                )}

                {editMode ? (
                    <div className="staff-card identity-card edit-mode">
                        <div className="edit-header">
                            <h3>Edit Profile</h3>
                            <button className="btn btn-ghost" style={{ padding: 6, minWidth: 'auto' }} onClick={() => setEditMode(false)}>
                                <X size={18} />
                            </button>
                        </div>
                        <div className="edit-form-fields">
                            <label>Name</label>
                            <input className="form-input" value={editData.name} onChange={e => setEditData(p => ({ ...p, name: e.target.value }))} />

                            <label>Phone</label>
                            <input className="form-input" value={editData.mobile} onChange={e => setEditData(p => ({ ...p, mobile: e.target.value }))} />

                            <label>Email</label>
                            <input className="form-input" value={editData.email} onChange={e => setEditData(p => ({ ...p, email: e.target.value }))} disabled placeholder="N/A" />

                            <label>Address</label>
                            <textarea className="form-input" rows={3} value={editData.address} onChange={e => setEditData(p => ({ ...p, address: e.target.value }))} disabled placeholder="N/A" />

                            {isAdmin && (
                                <>
                                    <label>Role</label>
                                    <select className="form-select" value={editData.role} onChange={e => setEditData(p => ({ ...p, role: e.target.value }))}>
                                        <option value="Front Office">Front Office</option>
                                        <option value="Designer">Designer</option>
                                        <option value="Printer">Printer</option>
                                        <option value="Accountant">Accountant</option>
                                        <option value="Other Staff">Other Staff</option>
                                        <option value="Admin">Admin</option>
                                    </select>

                                    <label>Branch</label>
                                    <select className="form-select" value={editData.branch_id} onChange={e => setEditData(p => ({ ...p, branch_id: e.target.value }))}>
                                        <option value="">Select Branch</option>
                                        {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                                    </select>
                                </>
                            )}
                        </div>
                        <div className="edit-actions">
                            <button className="btn btn-secondary" onClick={() => setEditMode(false)}>Cancel</button>
                            <button className="btn btn-primary" onClick={handleSaveProfile} disabled={saving}>
                                {saving ? 'Saving\u2026' : 'Save Changes'}
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="staff-profile-grid">
                        {/* Left: Identity card */}
                        <div className="staff-card identity-card">
                            <div className="staff-avatar-wrap">
                                <div className="staff-avatar">
                                    {employee.image_url ? (
                                        <SecureImage src={employee.image_url} alt={employee.name} width={56} height={56} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} />
                                    ) : (
                                        employee.name?.charAt(0).toUpperCase()
                                    )}
                                </div>
                                <div className="staff-avatar-info">
                                    <h2 className="staff-name">{employee.name}</h2>
                                    <span className={`role-badge role-${employee.role?.toLowerCase().replace(/\s+/g, '_')}`}>
                                        {formatRole(employee.role)}
                                    </span>
                                </div>
                            </div>

                            <div className="staff-meta-row">
                                <Building size={15} />
                                <span>{employee.branch_name || '\u2014'}</span>
                            </div>
 
                            <div className="staff-meta-row">
                                <Calendar size={15} />
                                <span>Joined {formatDate(employee.created_at)}</span>
                            </div>

                            <div className="staff-meta-row">
                                <IndianRupee size={15} />
                                <span>{employee.salary_type === 'Monthly' ? `Monthly Salary: ₹${Number(employee.base_salary || 0).toLocaleString('en-IN')}` : `Daily Wage: ₹${Number(employee.daily_rate || 0).toLocaleString('en-IN')}`}</span>
                            </div>

                            <div className="identity-actions">
                                {canEdit && (
                                    <button className="btn btn-secondary btn-block" onClick={enterEditMode}>
                                        <Edit3 size={15} /> Edit Profile
                                    </button>
                                )}
                                {isAdmin && (
                                    <button className="btn btn-ghost btn-block" style={{ color: 'var(--error)' }} onClick={handleDeactivate}>
                                        <UserX size={15} />
                                        {employee.is_active !== false ? 'Deactivate' : 'Reactivate'}
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* Right: Detail cards */}
                        <div className="staff-detail-column">
                            <div className="staff-card">
                                <h3 className="staff-card-title">Contact Info</h3>
                                <div className="staff-detail-list">
                                    <div className="detail-row" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                        <Phone size={16} />
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                            <a href={`tel:${employee.user_id}`} style={{ color: 'var(--accent)', textDecoration: 'none', fontWeight: 600 }}>
                                                {employee.user_id || '\u2014'}
                                            </a>
                                            {employee.user_id && (
                                                <a 
                                                    href={`https://wa.me/91${employee.user_id.replace(/[^\d]/g, '')}`} 
                                                    target="_blank" 
                                                    rel="noreferrer"
                                                    className="employee-detail__whatsapp-btn"
                                                >
                                                    <WhatsAppIcon /> WhatsApp
                                                </a>
                                            )}
                                        </div>
                                    </div>
                                    <div className="detail-row">
                                        <Mail size={16} />
                                        <span>{'\u2014'}</span>
                                    </div>
                                    <div className="detail-row">
                                        <MapPin size={16} />
                                        <span>{'\u2014'}</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Work History / Attendance & Salary are hidden while editing the staff details */}
                {!editMode && (<>
                <div className="employee-detail__tabs">
                    <button
                        onClick={() => setActiveTab('work')}
                        className={`employee-detail__tab ${activeTab === 'work' ? 'is-active' : ''}`}
                    >
                        <Briefcase className="employee-detail__tab-icon" />
                        Work History
                    </button>
                    <button
                        onClick={() => setActiveTab('attendance')}
                        className={`employee-detail__tab ${activeTab === 'attendance' ? 'is-active' : ''}`}
                    >
                        <Clock className="employee-detail__tab-icon" />
                        Attendance & Salary
                    </button>
                </div>

                <div className="employee-detail__panel">
                    {activeTab === 'work' && (
                        <div>
                            <h2 className="employee-detail__section-title">Assigned Jobs</h2>
                            {workHistory.length === 0 ? (
                                <div className="employee-detail__empty">
                                    <Briefcase className="employee-detail__empty-icon" />
                                    <p>No jobs assigned yet</p>
                                </div>
                            ) : (
                                <div className="employee-detail__list">
                                    {workHistory.map(job => (
                                        <div key={job.id} className="employee-detail__job-card">
                                            <div className="employee-detail__job-header">
                                                <h3>{job.job_name}</h3>
                                                <span className={`employee-detail__status ${job.status === 'Completed'
                                                    ? 'is-complete'
                                                    : job.status === 'Processing'
                                                        ? 'is-processing'
                                                        : 'is-pending'
                                                    }`}>
                                                    {job.status}
                                                </span>
                                            </div>
                                            <p className="employee-detail__job-meta">
                                                Job #{job.job_number} • {job.customer_name}
                                            </p>
                                            <div className="employee-detail__job-info">
                                                <span>₹{(parseFloat(job.total_amount) || 0).toFixed(2)}</span>
                                                <span>Qty: {job.quantity || 0}</span>
                                                {job.delivery_date && (
                                                    <span className="employee-detail__job-date">
                                                        <Clock size={14} />
                                                        {new Date(job.delivery_date).toLocaleDateString()}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {activeTab === 'attendance' && (
                        <div>
                            <div className="employee-detail__section-header">
                                <h2 className="employee-detail__section-title">Attendance & Salary</h2>
                                <div className="employee-detail__header-actions">
                                    <input
                                        type="month"
                                        value={currentMonth}
                                        onChange={(e) => setCurrentMonth(e.target.value)}
                                        className="employee-detail__month-selector"
                                    />
                                    {['Admin', 'Front Office'].includes(auth.getUser()?.role) && (
                                        attendanceMarkedToday ?
                                            <button
                                                onClick={() => { const now = new Date(); setAttendanceForm(f => ({ ...f, time: now.toTimeString().slice(0, 5) })); setShowAttendanceModal(true); }}
                                                className="employee-detail__cta employee-detail__cta--warning"
                                            >
                                                Change Attendance
                                            </button>
                                            : <button
                                                onClick={() => { const now = new Date(); setAttendanceForm(f => ({ ...f, time: now.toTimeString().slice(0, 5) })); setShowAttendanceModal(true); }}
                                                className="employee-detail__cta employee-detail__cta--mark"
                                            >
                                                ✓ Mark Attendance
                                            </button>
                                    )}
                                    {['Admin', 'Front Office'].includes(auth.getUser()?.role) && attendanceMarkedToday && ((todayStatus || (todayRecord && todayRecord.status)) === 'Present' || (todayStatus || (todayRecord && todayRecord.status)) === 'Half Day') && (
                                        <button
                                            onClick={markGoneNow}
                                            className="employee-detail__cta employee-detail__cta--ghost"
                                            title="Record gone time now"
                                            style={{ marginLeft: 8 }}
                                        >
                                            Mark Gone
                                        </button>
                                    )}
                                    {['Admin', 'Front Office'].includes(auth.getUser()?.role) && (
                                        <button
                                            onClick={() => setShowPaySalaryModal(true)}
                                            className="employee-detail__cta employee-detail__cta--pay"
                                        >
                                            <IndianRupee size={15} /> Pay Salary
                                        </button>
                                    )}
                                </div>
                            </div>
                            {/* Attendance Marking Modal */}
                            {showAttendanceModal && (
                                <div className="employee-detail__modal">
                                    <div className="employee-detail__modal-card" style={{ background: 'var(--surface, #fff)', borderRadius: 12, boxShadow: '0 4px 24px #0001', padding: 24, minWidth: 320 }}>
                                        <h3 style={{ fontSize: 18, fontWeight: 700, color: 'var(--accent)', marginBottom: 16 }}>Attendance Change</h3>
                                        {attendanceMarkedToday ? (
                                            auth.getUser()?.role === 'Admin' ? (
                                                <form onSubmit={handleAttendanceSubmit}>
                                                    <div style={{ marginBottom: 16 }}>
                                                        <label style={{ fontWeight: 600, color: 'var(--muted)' }}>Status</label>
                                                        <select
                                                            value={attendanceForm.status}
                                                            onChange={e => setAttendanceForm(f => ({ ...f, status: e.target.value, time: '' }))}
                                                            className="employee-detail__input"
                                                            style={{ width: '100%', marginTop: 4 }}
                                                        >
                                                            <option>Present</option>
                                                            <option>Absent</option>
                                                            <option>Half Day</option>
                                                        </select>
                                                    </div>
                                                    {(attendanceForm.status === 'Present' || attendanceForm.status === 'Half Day') && (
                                                        <>
                                                        <div style={{ marginBottom: 16 }}>
                                                            <label style={{ fontWeight: 600, color: 'var(--muted)' }}>In Time</label>
                                                            <input
                                                                type="time"
                                                                value={attendanceForm.time}
                                                                onChange={e => setAttendanceForm(f => ({ ...f, time: e.target.value }))}
                                                                className="employee-detail__input"
                                                                style={{ width: '100%', marginTop: 4 }}
                                                                required
                                                            />
                                                        </div>
                                                        <div style={{ marginBottom: 16 }}>
                                                            <label style={{ fontWeight: 600, color: 'var(--muted)' }}>Out Time</label>
                                                            <input
                                                                type="time"
                                                                value={attendanceForm.gone_time}
                                                                onChange={e => setAttendanceForm(f => ({ ...f, gone_time: e.target.value }))}
                                                                className="employee-detail__input"
                                                                style={{ width: '100%', marginTop: 4 }}
                                                            />
                                                        </div>
                                                        
                                                        </>
                                                    )}
                                                    <div style={{ marginBottom: 16 }}>
                                                        <label style={{ fontWeight: 600, color: 'var(--muted)' }}>Notes</label>
                                                        <textarea
                                                            value={attendanceForm.notes}
                                                            onChange={e => setAttendanceForm(f => ({ ...f, notes: e.target.value }))}
                                                            className="employee-detail__textarea"
                                                            style={{ width: '100%', marginTop: 4 }}
                                                        />
                                                    </div>
                                                    {attendanceSubmitError && <div style={{ color: 'var(--error)', margin: '8px 0', fontSize: 13 }}>{attendanceSubmitError}</div>}
                                                    <div style={{ display: 'flex', gap: 10, marginTop: 16, justifyContent: 'flex-end' }}>
                                                        <button type="button" className="employee-detail__btn is-ghost" onClick={() => setShowAttendanceModal(false)} style={{ minWidth: 80 }}>Cancel</button>
                                                        <button type="submit" className="employee-detail__btn is-primary" style={{ background: 'var(--accent)', color: 'var(--on-accent)', minWidth: 80 }}>Save</button>
                                                    </div>
                                                </form>
                                            ) : (
                                                <form onSubmit={async (e) => {
                                                    e.preventDefault();
                                                    setAttendanceSubmitError('');
                                                    try {
                                                        // Send request to admin for change
                                                        await api.post(`/staff/${staffId}/attendance-change-request`, {
                                                            attendance_date: serverToday(),
                                                            requested_status: attendanceForm.status,
                                                            requested_time: attendanceForm.time,
                                                            requested_gone_time: attendanceForm.gone_time || undefined,
                                                            requested_notes: attendanceForm.notes,
                                                            requested_by: auth.getUser()?.user_id,
                                                        });
                                                        setShowAttendanceModal(false);
                                                        setAttendanceForm({ status: 'Present', time: '09:00', gone_time: '', notes: '' });
                                                        setConfirmDialog({
                                                            show: true,
                                                            title: 'Request Submitted',
                                                            message: (
                                                                <div style={{ textAlign: 'center' }}>
                                                                    <div style={{ color: 'var(--accent)', fontWeight: 700, fontSize: 16, marginBottom: 8 }}>Sent to Admin</div>
                                                                    <div style={{ fontSize: 13, color: 'var(--muted)' }}>Your attendance change request has been sent for review.</div>
                                                                </div>
                                                            ),
                                                            type: 'alert'
                                                        });
                                                    } catch (err) {
                                                        setAttendanceSubmitError(err.response?.data?.message || 'Failed to send request');
                                                    }
                                                }}>
                                                    <div style={{ marginBottom: 16 }}>
                                                        <label style={{ fontWeight: 600, color: 'var(--muted)' }}>Requested Status</label>
                                                        <select
                                                            value={attendanceForm.status}
                                                            onChange={e => setAttendanceForm(f => ({ ...f, status: e.target.value, time: '' }))}
                                                            className="employee-detail__input"
                                                            style={{ width: '100%', marginTop: 4 }}
                                                        >
                                                            <option>Present</option>
                                                            <option>Absent</option>
                                                            <option>Half Day</option>
                                                        </select>
                                                    </div>
                                                    {(attendanceForm.status === 'Present' || attendanceForm.status === 'Half Day') && (
                                                        <>
                                                        <div style={{ marginBottom: 16 }}>
                                                            <label style={{ fontWeight: 600, color: 'var(--muted)' }}>Requested In Time</label>
                                                            <input
                                                                type="time"
                                                                value={attendanceForm.time}
                                                                onChange={e => setAttendanceForm(f => ({ ...f, time: e.target.value }))}
                                                                className="employee-detail__input"
                                                                style={{ width: '100%', marginTop: 4 }}
                                                                required
                                                            />
                                                        </div>
                                                        <div style={{ marginBottom: 16 }}>
                                                            <label style={{ fontWeight: 600, color: 'var(--muted)' }}>Requested Out Time</label>
                                                            <input
                                                                type="time"
                                                                value={attendanceForm.gone_time}
                                                                onChange={e => setAttendanceForm(f => ({ ...f, gone_time: e.target.value }))}
                                                                className="employee-detail__input"
                                                                style={{ width: '100%', marginTop: 4 }}
                                                            />
                                                        </div>
                                                        
                                                        </>
                                                    )}
                                                    <div style={{ marginBottom: 16 }}>
                                                        <label style={{ fontWeight: 600, color: 'var(--muted)' }}>Notes</label>
                                                        <textarea
                                                            value={attendanceForm.notes}
                                                            onChange={e => setAttendanceForm(f => ({ ...f, notes: e.target.value }))}
                                                            className="employee-detail__textarea"
                                                            style={{ width: '100%', marginTop: 4 }}
                                                        />
                                                    </div>
                                                    {attendanceSubmitError && <div style={{ color: 'var(--error)', margin: '8px 0', fontSize: 13 }}>{attendanceSubmitError}</div>}
                                                    <div style={{ display: 'flex', gap: 10, marginTop: 16, justifyContent: 'flex-end' }}>
                                                        <button type="button" className="employee-detail__btn is-ghost" onClick={() => setShowAttendanceModal(false)} style={{ minWidth: 80 }}>Cancel</button>
                                                        <button type="submit" className="employee-detail__btn is-primary" style={{ background: 'var(--accent)', color: 'var(--on-accent)', minWidth: 80 }}>Request Change</button>
                                                    </div>
                                                </form>
                                            )
                                        ) : (
                                            <form onSubmit={handleAttendanceSubmit}>
                                                <div style={{ marginBottom: 16 }}>
                                                    <label style={{ fontWeight: 600, color: 'var(--muted)' }}>Status</label>
                                                    <select
                                                        value={attendanceForm.status}
                                                        onChange={e => setAttendanceForm(f => ({ ...f, status: e.target.value, time: '' }))}
                                                        className="employee-detail__input"
                                                        style={{ width: '100%', marginTop: 4 }}
                                                    >
                                                        <option>Present</option>
                                                        <option>Absent</option>
                                                        <option>Half Day</option>
                                                    </select>
                                                </div>
                                                {(attendanceForm.status === 'Present' || attendanceForm.status === 'Half Day') && (
                                                    <div style={{ marginBottom: 16 }}>
                                                        <label style={{ fontWeight: 600, color: 'var(--muted)' }}>In Time</label>
                                                        <input
                                                            type="time"
                                                            value={attendanceForm.time}
                                                            onChange={e => setAttendanceForm(f => ({ ...f, time: e.target.value }))}
                                                            className="employee-detail__input"
                                                            style={{ width: '100%', marginTop: 4 }}
                                                            required
                                                        />
                                                    </div>
                                                )}
                                                <div style={{ marginBottom: 16 }}>
                                                    <label style={{ fontWeight: 600, color: 'var(--muted)' }}>Notes</label>
                                                    <textarea
                                                        value={attendanceForm.notes}
                                                        onChange={e => setAttendanceForm(f => ({ ...f, notes: e.target.value }))}
                                                        className="employee-detail__textarea"
                                                        style={{ width: '100%', marginTop: 4 }}
                                                    />
                                                </div>
                                                {attendanceSubmitError && <div style={{ color: 'var(--error)', margin: '8px 0', fontSize: 13 }}>{attendanceSubmitError}</div>}
                                                <div style={{ display: 'flex', gap: 10, marginTop: 16, justifyContent: 'flex-end' }}>
                                                    <button type="button" className="employee-detail__btn is-ghost" onClick={() => setShowAttendanceModal(false)} style={{ minWidth: 80 }}>Cancel</button>
                                                    <button type="submit" className="employee-detail__btn is-primary" style={{ background: 'var(--accent)', color: 'var(--on-accent)', minWidth: 80 }}>Save</button>
                                                </div>
                                            </form>
                                        )}
                                    </div>
                                </div>

                            )}
                            {attendanceError && (
                                <div style={{ background: 'var(--error-bg)', padding: '12px', borderRadius: '4px', marginBottom: '16px', color: 'var(--error)', fontSize: '13px' }}>
                                    {attendanceError}
                                </div>
                            )}

                            {salaryCalculationError && (
                                <div style={{ background: 'var(--error-bg)', padding: '12px', borderRadius: '4px', marginBottom: '16px', color: 'var(--error)', fontSize: '13px' }}>
                                    {salaryCalculationError}
                                </div>
                            )}

                            {!salaryCalculation && !salaryCalculationError ? (
                                <div className="employee-detail__empty" style={{ background: 'var(--surface-2)', padding: '24px', borderRadius: '6px', textAlign: 'center' }}>
                                    <Clock className="employee-detail__empty-icon" />
                                    <p>Loading attendance data for {currentMonth}...</p>
                                </div>
                            ) : null}

                            {salaryCalculation && (
                                <React.Fragment>
                                    {/* Row 1: Attendance Metrics (Present, Absent, Holiday, Half Day) */}
                                    <div className="employee-detail__metrics-grid-4">
                                        <div className="employee-detail__summary-card employee-detail__summary-card--present">
                                            <div style={{ fontSize: 10, textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.05em' }}>Present</div>
                                            <div style={{ fontSize: 22, fontWeight: 800 }}>{salaryCalculation.attendance?.present || 0}</div>
                                        </div>
                                        <div className="employee-detail__summary-card employee-detail__summary-card--absent">
                                            <div style={{ fontSize: 10, textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.05em' }}>Absent</div>
                                            <div style={{ fontSize: 22, fontWeight: 800 }}>{(salaryCalculation.attendance?.absent || 0) + (salaryCalculation.attendance?.leave || 0)}</div>
                                        </div>
                                        <div className="employee-detail__summary-card employee-detail__summary-card--holiday">
                                            <div style={{ fontSize: 10, textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.05em' }}>Holiday</div>
                                            <div style={{ fontSize: 22, fontWeight: 800 }}>{salaryCalculation.attendance?.holiday || 0}</div>
                                        </div>
                                        <div className="employee-detail__summary-card employee-detail__summary-card--halfday">
                                            <div style={{ fontSize: 10, textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.05em' }}>Half Day</div>
                                            <div style={{ fontSize: 22, fontWeight: 800 }}>{salaryCalculation.attendance?.halfday || 0}</div>
                                        </div>
                                    </div>

                                    {/* Row 2: Salary Calculation (Calculated Salary, Total Paid, Remaining) */}
                                    <div className="employee-detail__metrics-grid-3">
                                        <div className="employee-detail__salary-card employee-detail__salary-card--calculated">
                                            <div style={{ fontSize: 10, textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.05em', opacity: 0.85 }}>Calculated Salary</div>
                                            <div style={{ fontSize: 22, fontWeight: 800 }}>₹{Number(salaryCalculation.calculation?.calculatedSalary || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                                        </div>
                                        <div className="employee-detail__salary-card employee-detail__salary-card--paid">
                                            <div style={{ fontSize: 10, textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.05em' }}>Total Paid</div>
                                            <div style={{ fontSize: 22, fontWeight: 800 }}>₹{Number(salaryCalculation.calculation?.totalPaid || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                                        </div>
                                        <div className="employee-detail__salary-card employee-detail__salary-card--remaining">
                                            <div style={{ fontSize: 10, textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.05em' }}>Remaining</div>
                                            <div style={{ fontSize: 22, fontWeight: 800 }}>₹{Number(salaryCalculation.calculation?.remaining || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                                        </div>
                                    </div>

                                    {/* Row 3 (Optional): Late arrivals and Overtime */}
                                    {((salaryCalculation.latetime && salaryCalculation.latetime.count > 0) || (salaryCalculation.overtime && salaryCalculation.overtime.count > 0)) && (
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 10, marginBottom: 20 }}>
                                            {salaryCalculation.latetime && salaryCalculation.latetime.count > 0 && (
                                                <div style={{ padding: 14, borderRadius: 10, background: 'var(--warning)18', border: '1px solid var(--warning)30' }}>
                                                    <div style={{ fontSize: 10, color: 'var(--warning)', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.05em' }}>Late Arrivals</div>
                                                    <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--warning)' }}>{salaryCalculation.latetime.count}</div>
                                                    <div style={{ fontSize: 10, color: 'var(--muted)' }}>{salaryCalculation.latetime.totalMinutes}min total</div>
                                                </div>
                                            )}
                                            {salaryCalculation.overtime && salaryCalculation.overtime.count > 0 && (
                                                <div style={{ padding: 14, borderRadius: 10, background: 'var(--accent)18', border: '1px solid var(--accent)30' }}>
                                                    <div style={{ fontSize: 10, color: 'var(--accent)', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.05em' }}>Overtime</div>
                                                    <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--accent)' }}>{salaryCalculation.overtime.totalHours}h</div>
                                                    <div style={{ fontSize: 10, color: 'var(--muted)' }}>{salaryCalculation.overtime.approvedHours}h approved</div>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                    {/* Main Layout Grid */}
                                    <div className="employee-detail__main-layout">
                                        <div className="employee-detail__main-left">
                                            {/* Calendar Grid */}
                                            {(() => {
                                                const [y, m] = currentMonth.split('-').map(Number);
                                                const firstDay = new Date(y, m - 1, 1).getDay();
                                                const daysInMonth = new Date(y, m, 0).getDate();
                                                const today = new Date();
                                                const attMap = {};
                                                (attendance || []).forEach(a => { 
                                                    const dateStr = typeof a.attendance_date === 'string' 
                                                        ? a.attendance_date.slice(0, 10) 
                                                        : new Date(a.attendance_date).toISOString().slice(0, 10);
                                                    const day = parseInt(dateStr.split('-')[2], 10);
                                                    attMap[day] = { status: a.status, optimistic: a._optimistic }; 
                                                });
                                                const statusCfg = {
                                                    Present: { color: 'var(--success)', bg: 'var(--success-bg)', label: 'P' },
                                                    Absent: { color: 'var(--error)', bg: 'var(--error-bg)', label: 'A' },
                                                    'Half Day': { color: 'var(--warning)', bg: 'var(--warning-bg)', label: '½' },
                                                    Holiday: { color: 'var(--info, var(--accent))', bg: 'var(--info-bg)', label: 'H' },
                                                    Leave: { color: 'var(--error)', bg: 'var(--error-bg)', label: 'A' },
                                                };
                                                const cells = [];
                                                for (let i = 0; i < firstDay; i++) cells.push(null);
                                                for (let d = 1; d <= daysInMonth; d++) {
                                                    const date = new Date(y, m - 1, d);
                                                    const entry = attMap[d];
                                                    cells.push({ day: d, status: entry?.status || null, optimistic: entry?.optimistic, isSunday: date.getDay() === 0, isToday: date.toDateString() === today.toDateString(), isFuture: date > today });
                                                }
                                                return (
                                                    <div style={{ background: 'var(--surface, #fff)', borderRadius: 12, border: '1px solid var(--border)', padding: 16 }}>
                                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 3, marginBottom: 4 }}>
                                                            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
                                                                <div key={d} style={{ textAlign: 'center', fontSize: 10, fontWeight: 700, color: d === 'Sun' ? 'var(--error)' : 'var(--muted)', padding: '3px 0', textTransform: 'uppercase' }}>{d}</div>
                                                            ))}
                                                        </div>
                                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 3 }}>
                                                            {cells.map((cell, idx) => {
                                                                if (!cell) return <div key={`e-${idx}`} />;
                                                                const cfg = cell.status ? statusCfg[cell.status] : null;
                                                                return (
                                                                    <div key={cell.day} style={{
                                                                        aspectRatio: '1', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                                                                        borderRadius: 6, fontSize: 12, fontWeight: cell.isToday ? 800 : 500,
                                                                        background: cell.isToday ? 'linear-gradient(135deg, var(--accent), rgba(var(--accent-rgb), 0.4))' : (cell.optimistic ? 'var(--bg-2, #eeeeee80)' : cfg?.bg || (cell.isSunday ? 'var(--error-bg)' : 'var(--surface-2)')),
                                                                        color: cell.isToday ? 'var(--on-accent)' : cell.isFuture ? 'var(--muted)' : (cell.optimistic ? 'var(--muted)' : cfg?.color || (cell.isSunday ? 'var(--error)' : 'inherit')),
                                                                        border: cell.isToday ? '2px solid var(--accent)' : (cell.optimistic ? '1px dashed var(--accent)' : '1px solid var(--border)'),
                                                                        opacity: cell.isFuture ? 0.4 : 1,
                                                                        position: 'relative'
                                                                    }} title={cell.status ? `${cell.day}: ${cell.status}${cell.optimistic ? ' (Updating...)' : ''}` : `${cell.day}`}>
                                                                        {cell.optimistic && <div style={{ position: 'absolute', top: 2, right: 2, width: 4, height: 4, borderRadius: '50%', background: 'var(--accent)' }} />}
                                                                        <span style={{ fontSize: 13, fontWeight: 600 }}>{cell.day}</span>
                                                                        {cfg && <span style={{ fontSize: 8, fontWeight: 700, marginTop: 1 }}>{cfg.label}</span>}
                                                                        {cell.isSunday && !cfg && !cell.isFuture && <span style={{ fontSize: 7, fontWeight: 600, marginTop: 1, opacity: 0.7 }}>OFF</span>}
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                        <div style={{ display: 'flex', gap: 12, marginTop: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
                                                            {Object.entries({ Present: 'var(--success-bg)', Absent: 'var(--error-bg)', 'Half Day': 'var(--warning-bg)', Holiday: 'var(--info-bg)' }).map(([k, bg]) => (
                                                                <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
                                                                    <div style={{ width: 10, height: 10, borderRadius: 2, background: bg, border: '1px solid var(--border)' }} />
                                                                    <span style={{ color: 'var(--muted)' }}>{k}</span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                );
                                            })()}

                                            {/* Salary Breakdown */}
                                            {salaryCalculation.calculation && (
                                                <div style={{ background: 'var(--surface, #fff)', borderRadius: 12, border: '1px solid var(--border)', padding: 16 }}>
                                                    <h3 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 12px' }}>
                                                        {salaryCalculation.staffType === 'Monthly' ? 'Monthly' : 'Daily'} Salary Breakdown
                                                    </h3>
                                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                                                        {salaryCalculation.staffType === 'Monthly' ? (
                                                            <>
                                                                {[
                                                                    ['Base Salary', `₹${Number(salaryCalculation.calculation.baseSalary || 0).toLocaleString('en-IN')}`],
                                                                    ['Calculated Days', `${salaryCalculation.calculation.workedDays || 0} / 26`],
                                                                    ['Attendance Base', `₹${Number(salaryCalculation.calculation.attendanceAdjustedSalary || 0).toLocaleString('en-IN')}`],
                                                                    ['Late Deduct', `-₹${Number(salaryCalculation.calculation.lateDeduction || 0).toLocaleString('en-IN')}`],
                                                                    ['Calculated Net', `₹${Number(salaryCalculation.calculation.calculatedSalary || 0).toLocaleString('en-IN')}`],
                                                                ].map(([label, value], i) => (
                                                                    <div key={i} style={{
                                                                        display: 'flex', justifyContent: 'space-between', padding: '7px 10px', borderRadius: 6,
                                                                        background: 'var(--bg, #ffffff08)', border: '1px solid var(--border)',
                                                                        gridColumn: i === 4 ? 'span 2' : 'span 1'
                                                                    }}>
                                                                        <span style={{ fontSize: 11, color: 'var(--muted)' }}>{label}</span>
                                                                        <span style={{ fontSize: 13, fontWeight: 600 }}>{value}</span>
                                                                    </div>
                                                                ))}
                                                            </>
                                                        ) : (
                                                            <>
                                                                {[
                                                                    ['Daily Rate', `₹${Number(salaryCalculation.calculation.dailyRate || 0).toLocaleString('en-IN')}`],
                                                                    ['Days Present', salaryCalculation.calculation.presentDays],
                                                                    ['Total Records', salaryCalculation.calculation.totalDays],
                                                                ].map(([label, value], i) => (
                                                                    <div key={i} style={{
                                                                        display: 'flex', justifyContent: 'space-between', padding: '7px 10px', borderRadius: 6,
                                                                        background: 'var(--bg, #ffffff08)', border: '1px solid var(--border)'
                                                                    }}>
                                                                        <span style={{ fontSize: 11, color: 'var(--muted)' }}>{label}</span>
                                                                        <span style={{ fontSize: 13, fontWeight: 600 }}>{value}</span>
                                                                    </div>
                                                                ))}
                                                            </>
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        <div className="employee-detail__main-right">
                                            {/* Attendance Log Table */}
                                            <div>
                                                <h3 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 12px' }}>Attendance Log</h3>
                                                {attendance && attendance.length === 0 ? (
                                                    <div className="employee-detail__empty">
                                                        <Clock className="employee-detail__empty-icon" />
                                                        <p>No attendance records for {currentMonth}</p>
                                                    </div>
                                                ) : (
                                                    <div className="table-scroll">
                                                        <table className="table" style={{ fontSize: 13 }}>
                                                            <thead>
                                                                <tr>
                                                                    <th>Date</th>
                                                                    <th>Day</th>
                                                                    <th>Status</th>
                                                                    <th>In</th>
                                                                    <th>Out</th>
                                                                    <th>Notes</th>
                                                                </tr>
                                                            </thead>
                                                            <tbody>
                                                                {attendance && attendance.map(record => {
                                                                    const d = new Date(record.attendance_date);
                                                                    const sCfg = {
                                                                        Present: { bg: 'var(--success-bg)', color: 'var(--success)' },
                                                                        Absent: { bg: 'var(--error-bg)', color: 'var(--text-danger, var(--error))' },
                                                                        'Half Day': { bg: 'var(--warning-bg)', color: 'var(--warning)' },
                                                                        Holiday: { bg: 'var(--info-bg)', color: 'var(--info, var(--accent))' },
                                                                        Leave: { bg: 'var(--error-bg)', color: 'var(--text-danger, var(--error))' },
                                                                    };
                                                                    const sc = sCfg[record.status] || {};
                                                                    return (
                                                                        <tr key={record.id}>
                                                                            <td>{d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</td>
                                                                            <td style={{ color: d.getDay() === 0 ? 'var(--error)' : 'inherit' }}>{d.toLocaleDateString('en-US', { weekday: 'short' })}</td>
                                                                            <td>
                                                                                <span style={{ padding: '2px 8px', borderRadius: 4, background: sc.bg || 'var(--secondary)', color: sc.color || 'var(--muted-foreground)', fontSize: 11, fontWeight: 600 }}>
                                                                                    {record.status === 'Leave' ? 'Absent' : record.status}
                                                                                </span>
                                                                            </td>
                                                                            <td style={{ fontSize: 12, color: record.in_time ? 'var(--text)' : 'var(--muted)' }}>{record.in_time ? record.in_time.slice(0, 5) : '—'}</td>

                                                                            <td style={{ fontSize: 12, color: getOutTime(record) ? 'var(--text)' : 'var(--muted)' }}>{getOutTime(record) || '—'}</td>
                                                                            <td style={{ color: 'var(--muted)', fontSize: 12 }}>{record.notes || '—'}</td>
                                                                        </tr>
                                                                    );
                                                                })}
                                                            </tbody>
                                                        </table>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Historic Salary Records */}
                                            {(() => {
                                                const filteredSalaryRecords = (salaryInfo?.salaryRecords || []).filter(record => {
                                                    return record.payment_month && record.payment_month.startsWith(currentMonth);
                                                });

                                                const filteredPayments = (salaryInfo?.recentPayments || []).filter(payment => {
                                                    return payment.payment_date && payment.payment_date.startsWith(currentMonth);
                                                });

                                                return (
                                                    <React.Fragment>
                                                        <div>
                                                            <h3 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 12px' }}>Historic Salary Records</h3>
                                                            {salaryCalculation?.salaryRecord && (
                                                                <div className="employee-detail__status-card" style={{ marginBottom: 16 }}>
                                                                    <CheckCircle className="employee-detail__status-icon" />
                                                                    <div>
                                                                        <p>
                                                                            Selected Month ({currentMonth}) Salary Details: <strong>₹{Number(salaryCalculation.salaryRecord.net_salary || 0).toFixed(2)}</strong>
                                                                        </p>
                                                                        <span>
                                                                            Status: <strong>{salaryCalculation.salaryRecord.status}</strong>
                                                                            {salaryCalculation.salaryRecord.paid_date && ` · Paid on ${new Date(salaryCalculation.salaryRecord.paid_date).toLocaleDateString()}`}
                                                                        </span>
                                                                    </div>
                                                                </div>
                                                            )}

                                                            {filteredSalaryRecords.length === 0 ? (
                                                                <div className="employee-detail__empty">
                                                                    <IndianRupee className="employee-detail__empty-icon" />
                                                                    <p>No salary records for {currentMonth}</p>
                                                                </div>
                                                            ) : (
                                                                <div className="employee-detail__table-wrap">
                                                                    <table className="employee-detail__table" style={{ fontSize: 13 }}>
                                                                        <thead>
                                                                            <tr>
                                                                                <th>Month</th>
                                                                                <th className="is-right">Base</th>
                                                                                <th className="is-right">Bonus</th>
                                                                                <th className="is-right">Deduction</th>
                                                                                <th className="is-right">Net</th>
                                                                                <th>Status</th>
                                                                                <th>Paid Date</th>
                                                                            </tr>
                                                                        </thead>
                                                                        <tbody>
                                                                            {filteredSalaryRecords.map(record => (
                                                                                <tr key={record.id}>
                                                                                    <td>
                                                                                        {new Date(record.payment_month).toLocaleDateString('en-IN', {
                                                                                            month: 'short',
                                                                                            year: 'numeric'
                                                                                        })}
                                                                                    </td>
                                                                                    <td className="is-right">₹{Number(record.base_salary || 0).toFixed(2)}</td>
                                                                                    <td className="is-right is-positive">+₹{Number(record.bonus || 0).toFixed(2)}</td>
                                                                                    <td className="is-right is-negative">-₹{Number(record.deduction || 0).toFixed(2)}</td>
                                                                                    <td className="is-right is-strong">₹{Number(record.net_salary || 0).toFixed(2)}</td>
                                                                                    <td>
                                                                                        <span className={`employee-detail__status ${record.status === 'Paid' ? 'is-complete' : record.status === 'Partial' ? 'is-processing' : 'is-pending'}`}>
                                                                                            {record.status}
                                                                                        </span>
                                                                                    </td>
                                                                                    <td>
                                                                                        {record.paid_date
                                                                                            ? new Date(record.paid_date).toLocaleDateString()
                                                                                            : '-'
                                                                                        }
                                                                                    </td>
                                                                                </tr>
                                                                            ))}
                                                                        </tbody>
                                                                    </table>
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* Recent Payments Transaction Ledger */}
                                                        {filteredPayments.length > 0 && (
                                                            <div className="employee-detail__payments-section" style={{ marginTop: 12 }}>
                                                                <div className="employee-detail__payments-head">
                                                                    <h3 className="employee-detail__payments-title">Payment Transactions for {currentMonth}</h3>
                                                                </div>
                                                                <div className="employee-detail__payments-list">
                                                                    {filteredPayments.map(payment => (
                                                                        <div key={payment.id} className="employee-detail__payment-card">
                                                                            <div className="employee-detail__payment-date">
                                                                                {new Date(payment.payment_date).toLocaleDateString('en-IN', {
                                                                                    month: 'short',
                                                                                    day: 'numeric',
                                                                                    year: 'numeric'
                                                                                })}
                                                                            </div>
                                                                            <div className="employee-detail__payment-amount">
                                                                                ₹{Number(payment.payment_amount).toFixed(2)}
                                                                            </div>
                                                                            <div className="employee-detail__payment-details">
                                                                                <div>
                                                                                    <span className="employee-detail__payment-method">
                                                                                        {payment.payment_method}
                                                                                    </span>
                                                                                </div>
                                                                                {payment.reference_number && (
                                                                                    <div><small>Ref: {payment.reference_number}</small></div>
                                                                                )}
                                                                                {payment.notes && (
                                                                                    <div><small>Note: {payment.notes}</small></div>
                                                                                )}
                                                                            </div>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                        )}
                                                    </React.Fragment>
                                                );
                                            })()}
                                        </div>
                                    </div>
                                </React.Fragment>
                            )}
                        </div>
                    )}
                </div>
                </>)}
            </div>

            {showPaySalaryModal && (
                <div className="employee-detail__modal">
                    <div className="employee-detail__modal-card">
                        <h3>Pay Salary for {employee?.name}</h3>

                        <div className="employee-detail__salary-info">
                            <div className="employee-detail__info-group">
                                <label>Salary Type</label>
                                <span className="employee-detail__info-value">{salaryInfo?.staff?.salary_type || 'Not Set'}</span>
                            </div>
                            <div className="employee-detail__info-group">
                                <label>{salaryInfo?.staff?.salary_type === 'Daily' ? 'Daily Rate' : 'Base Salary'}</label>
                                <span className="employee-detail__info-value">₹{(salaryInfo?.staff?.salary_type === 'Daily' ? salaryInfo?.staff?.daily_rate : salaryInfo?.staff?.base_salary) || 0}</span>
                            </div>
                            <div className="employee-detail__info-group">
                                <label>Pending Payment</label>
                                <span className="employee-detail__info-value is-accent">₹{pendingPayment.toFixed(2)}</span>
                            </div>
                        </div>

                        <form onSubmit={handlePaySalary} className="employee-detail__form">
                            <div>
                                <label>Payment Amount *</label>
                                <div className="employee-detail__currency">
                                    <span>₹</span>
                                    <input
                                        type="number"
                                        step="0.01"
                                        required
                                        placeholder="0.00"
                                        value={salaryForm.payment_amount}
                                        onChange={(e) => setSalaryForm(prev => ({ ...prev, payment_amount: e.target.value }))}
                                        className="employee-detail__input"
                                    />
                                </div>
                            </div>

                            <div>
                                <label>Payment Method</label>
                                <select
                                    value={salaryForm.payment_method}
                                    onChange={(e) => setSalaryForm(prev => ({ ...prev, payment_method: e.target.value }))}
                                    className="employee-detail__input"
                                >
                                    <option>Cash</option>
                                    <option>UPI</option>
                                    <option>Cheque</option>
                                    <option>Account Transfer</option>
                                </select>
                            </div>

                            {salaryForm.payment_method !== 'Cash' && (
                                <div>
                                    <label>Reference Number</label>
                                    <input
                                        type="text"
                                        placeholder="UTR, Cheque No., etc."
                                        value={salaryForm.reference_number}
                                        onChange={(e) => setSalaryForm(prev => ({ ...prev, reference_number: e.target.value }))}
                                        className="employee-detail__input"
                                    />
                                </div>
                            )}

                            <div>
                                <label>Notes</label>
                                <textarea
                                    rows="2"
                                    placeholder="Any additional notes..."
                                    value={salaryForm.notes}
                                    onChange={(e) => setSalaryForm(prev => ({ ...prev, notes: e.target.value }))}
                                    className="employee-detail__textarea"
                                />
                            </div>

                            <div className="employee-detail__actions">
                                <button
                                    type="button"
                                    onClick={() => setShowPaySalaryModal(false)}
                                    disabled={submitting}
                                    className="employee-detail__btn is-ghost"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={submitting}
                                    className="employee-detail__btn is-primary"
                                >
                                    {submitting && <Loader2 className="employee-detail__spinner" />}
                                    Pay Now
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
            {confirmDialog.show && (
                <div className="employee-detail__modal" style={{ zIndex: 'var(--z-modal)', background: 'var(--shadow-sm)', backdropFilter: 'blur(4px)' }}>
                    <div className="employee-detail__modal-card" style={{
                        textAlign: 'center',
                        padding: '32px 24px',
                        borderRadius: 24,
                        maxWidth: 380,
                        border: '1px solid var(--border)',
                        background: 'var(--surface)',
                        boxShadow: '0 20px 40px rgba(0,0,0,0.3)'
                    }}>
                        <div style={{
                            width: 64, height: 64, borderRadius: 20,
                            background: confirmDialog.type === 'alert' ? 'var(--accent)' : 'var(--warning)',
                            display: 'grid', placeItems: 'center', margin: '0 auto 20px',
                            color: confirmDialog.type === 'alert' ? 'var(--accent)' : 'var(--warning)'
                        }}>
                            {confirmDialog.type === 'alert' ? <CheckCircle size={32} /> : <AlertCircle size={32} />}
                        </div>

                        <h3 style={{ fontSize: 20, fontWeight: 800, marginBottom: 12, color: 'var(--text)' }}>
                            {confirmDialog.title}
                        </h3>

                        <div style={{
                            fontSize: 15,
                            lineHeight: 1.6,
                            color: 'var(--text-secondary)',
                            marginBottom: 32,
                            padding: '0 10px'
                        }}>
                            {confirmDialog.message}
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: confirmDialog.type === 'confirm' ? '1fr 1.2fr' : '1fr', gap: 12 }}>
                            {confirmDialog.type === 'confirm' && (
                                <button
                                    className="employee-detail__btn"
                                    onClick={() => setConfirmDialog(prev => ({ ...prev, show: false }))}
                                    style={{
                                        background: 'var(--bg-2)',
                                        color: 'var(--text)',
                                        border: '1px solid var(--border)',
                                        borderRadius: 12,
                                        height: 48,
                                        fontSize: 14,
                                        fontWeight: 600
                                    }}
                                >
                                    Cancel
                                </button>
                            )}
                            <button
                                className="employee-detail__btn"
                                onClick={() => {
                                    if (confirmDialog.onConfirm) confirmDialog.onConfirm();
                                    setConfirmDialog(prev => ({ ...prev, show: false }));
                                }}
                                style={{
                                    background: confirmDialog.type === 'confirm' ? 'var(--accent)' : 'var(--success)',
                                    color: 'var(--text)', // Dark text as requested
                                    borderRadius: 12,
                                    height: 48,
                                    padding: '0 20px',
                                    fontSize: 14,
                                    fontWeight: 700,
                                    border: 'none',
                                    boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
                                    cursor: 'pointer'
                                }}
                            >
                                {confirmDialog.type === 'confirm' ? 'Confirm Payment' : 'Got it'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </PageContainer>
    );
};

export default EmployeeDetail;
