import { useSEO } from '../hooks/useSEO';
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Briefcase, FileText, Search, ChevronDown, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import auth from '../services/auth';
import localDb from '../services/localDb';
import { useOfflineSync } from '../hooks/useOffline';
import LoadingButton from '../components/LoadingButton';
import BranchSelect from '../components/ui/BranchSelect';
import PageContainer from '../components/ui/PageContainer';

const JOB_TYPES = ['All', 'Offset', 'Laser', 'Other'];
const PRIORITIES = ['All', 'High', 'Medium', 'Low'];
const ACTIVE_STATUSES = ['Pending', 'In Progress'];
const DONE_STATUSES = ['Completed', 'Cancelled'];

const OtherStaffDashboard = () => {
    useSEO('Other Staff Dashboard');

  const navigate = useNavigate();
  const user = auth.getUser();
  const staffId = user?.id;
  const userRole = user?.role;
  const { isOnline } = useOfflineSync();
  const [loading, setLoading] = useState(true);
  const [workHistory, setWorkHistory] = useState([]);
  const [branches, setBranches] = useState([]);
  const [search, setSearch] = useState('');
  const [selectedBranch, setSelectedBranch] = useState('');
  const [selectedType, setSelectedType] = useState('All');
  const [selectedPriority, setSelectedPriority] = useState('All');
  const [activeTab, setActiveTab] = useState('active');
  const [fetchError, setFetchError] = useState(false);
  const [_retryCount, setRetryCount] = useState(0);

  const fetchDashboard = useCallback(async () => {
    if (!staffId) return;
    setLoading(true);
    setFetchError(false);
    try {
      const [history, branchList] = await Promise.all([
        localDb.getStaffWorkHistory(staffId, userRole),
        localDb.getBranches()
      ]);
      setWorkHistory(history || []);
      setBranches(branchList || []);
    } catch (err) {
      console.error('Dashboard fetch error:', err);
      setFetchError(true);
    } finally {
      setLoading(false);
    }
  }, [staffId]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  // Auto-refresh when returning to the page
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        fetchDashboard();
      }
    };

    window.addEventListener('visibilitychange', handleVisibilityChange);
    return () => window.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [fetchDashboard]);

  const handleJobClick = (jobId) => {
    navigate(`/dashboard/jobs/${jobId}`);
  };

  const getBranchName = useCallback((branchId) => {
    if (!branches || branches.length === 0) return `Branch ${branchId}`;
    const idStr = String(branchId).trim();
    for (let b of branches) {
      if (String(b.id).trim() === idStr || parseInt(b.id) === parseInt(branchId)) {
        return b.name || `Branch ${branchId}`;
      }
    }
    return `Branch ${branchId}`;
  }, [branches]);

  const getStatusColor = (status) => {
    const statusMap = {
      'Processing': { bg: 'var(--accent)', text: 'var(--card)' },
      'Pending': { bg: 'var(--warning)', text: 'var(--card)' },
      'In Progress': { bg: 'var(--accent)', text: 'var(--card)' },
      'Completed': { bg: 'var(--success)', text: 'var(--card)' },
      'Delivered': { bg: 'var(--accent)', text: 'var(--card)' },
      'Cancelled': { bg: 'var(--destructive)', text: 'var(--card)' },
      'Failed': { bg: 'var(--destructive)', text: 'var(--card)' }
    };
    return statusMap[status] || { bg: 'var(--muted-foreground)', text: 'var(--card)' };
  };

  // Filter jobs based on tab, search, branch, type, and priority
  const filteredJobs = useMemo(() => {
    return workHistory.filter(job => {
      // Tab filter - active vs completed/cancelled based on ASSIGNMENT or JOB status
      const st = String(job.assignment_status || job.status || 'Pending').trim();
      const isCompleted = ['Completed', 'Cancelled', 'Delivered', 'completed', 'cancelled', 'delivered'].includes(st);
      const isActive = !isCompleted;
      
      const matchesTab = activeTab === 'active' ? isActive : isCompleted;

      // Search filter
      const matchesSearch = search === '' || 
        job.job_number?.toLowerCase().includes(search.toLowerCase()) ||
        job.job_name?.toLowerCase().includes(search.toLowerCase()) ||
        job.customer_name?.toLowerCase().includes(search.toLowerCase());
      
      // Branch filter
      const matchesBranch = selectedBranch === '' || job.branch_id === parseInt(selectedBranch);
      
      // Type filter - map job type to our categories
      let jobType = 'Other';
      if (job.job_name?.toLowerCase().includes('offset')) jobType = 'Offset';
      else if (job.job_name?.toLowerCase().includes('laser')) jobType = 'Laser';
      const matchesType = selectedType === 'All' || selectedType === jobType;
      
      // Priority filter
      const matchesPriority = selectedPriority === 'All';
      
      return matchesTab && matchesSearch && matchesBranch && matchesType && matchesPriority;
    });
  }, [workHistory, activeTab, search, selectedBranch, selectedType, selectedPriority]);

  const activeCount = useMemo(() => {
    return workHistory.filter(j => !['Completed', 'Cancelled', 'Delivered', 'completed', 'cancelled', 'delivered'].includes(String(j.assignment_status || j.status || 'Pending').trim())).length;
  }, [workHistory]);

  const completedCount = useMemo(() => {
    return workHistory.filter(j => ['Completed', 'Cancelled', 'Delivered', 'completed', 'cancelled', 'delivered'].includes(String(j.assignment_status || j.status || 'Pending').trim())).length;
  }, [workHistory]);

  if (loading && workHistory.length === 0) {
    return (
      <PageContainer>
        <div className="skeleton" style={{ width: 280, height: 28, marginBottom: 8, borderRadius: 6 }} />
        <div className="skeleton" style={{ width: 200, height: 14, marginBottom: 24, borderRadius: 6 }} />
        <div className="skeleton" style={{ width: '100%', height: 48, marginBottom: 16, borderRadius: 8 }} />
        {[1,2,3].map(i => (
          <div key={i} className="skeleton" style={{ width: '100%', height: 72, marginBottom: 8, borderRadius: 8 }} />
        ))}
      </PageContainer>
    );
  }

  if (fetchError && workHistory.length === 0) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '400px' }}>
        <div style={{ textAlign: 'center', color: 'var(--muted)' }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>⚠️</div>
          <p style={{ margin: '0 0 16px' }}>Unable to load dashboard data.</p>
          <button className="btn btn-primary" onClick={() => { setRetryCount(c => c + 1); fetchDashboard(); }}>
            <RefreshCw size={16} /> Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <PageContainer>
      {/* Header */}
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 8px', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Briefcase size={28} /> Your Assigned Jobs
        </h1>
        <p style={{ fontSize: 13, color: 'var(--muted)', margin: 0 }}>Track and manage your assigned work orders</p>
      </div>

      {/* Tabs */}
      <div style={{
        display: 'flex',
        gap: '24px',
        borderBottom: '1px solid var(--border)',
        marginBottom: '24px',
        paddingBottom: '12px'
      }}>
        <button
          onClick={() => setActiveTab('active')}
          style={{
            background: 'none',
            border: 'none',
            fontSize: '15px',
            fontWeight: activeTab === 'active' ? 600 : 400,
            color: activeTab === 'active' ? 'var(--text-primary)' : 'var(--muted)',
            cursor: 'pointer',
            paddingBottom: '8px',
            borderBottom: activeTab === 'active' ? '2px solid var(--accent)' : 'none',
            transition: 'all 0.2s ease'
          }}
        >
          My Active Jobs <span style={{ fontSize: 12, marginLeft: '6px', background: activeTab === 'active' ? 'var(--accent)' : 'var(--bg-tertiary)', color: activeTab === 'active' ? 'var(--shadow-sm)' : 'var(--text-primary)', padding: '2px 8px', borderRadius: '12px', fontWeight: 600 }}>{activeCount}</span>
        </button>
        <button
          onClick={() => setActiveTab('completed')}
          style={{
            background: 'none',
            border: 'none',
            fontSize: '15px',
            fontWeight: activeTab === 'completed' ? 600 : 400,
            color: activeTab === 'completed' ? 'var(--text-primary)' : 'var(--muted)',
            cursor: 'pointer',
            paddingBottom: '8px',
            borderBottom: activeTab === 'completed' ? '2px solid var(--accent)' : 'none',
            transition: 'all 0.2s ease'
          }}
        >
          Completed / Cancelled <span style={{ fontSize: 12, marginLeft: '6px', background: activeTab === 'completed' ? 'var(--accent)' : 'var(--bg-tertiary)', color: activeTab === 'completed' ? 'var(--shadow-sm)' : 'var(--text-primary)', padding: '2px 8px', borderRadius: '12px', fontWeight: 600 }}>{completedCount}</span>
        </button>
      </div>

      {/* Search Bar */}
      <div style={{
        display: 'flex',
        gap: '12px',
        marginBottom: '24px',
        flexWrap: 'wrap',
        alignItems: 'center'
      }}>
        <div style={{
          position: 'relative',
          flex: '1 1 300px',
          minWidth: '200px'
        }}>
          <Search size={16} style={{
            position: 'absolute',
            left: '12px',
            top: '50%',
            transform: 'translateY(-50%)',
            color: 'var(--muted)',
            pointerEvents: 'none'
          }} />
          <input
            type="text"
            placeholder="Search by Job No, Name, or Customer..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              width: '100%',
              padding: '10px 12px 10px 36px',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border)',
              borderRadius: '6px',
              fontSize: '13px',
              color: 'var(--text-primary)',
              outline: 'none',
              transition: 'border 0.2s'
            }}
            onFocus={(e) => {
              e.currentTarget.style.borderColor = 'var(--accent)';
            }}
            onBlur={(e) => {
              e.currentTarget.style.borderColor = 'var(--border)';
            }}
          />
        </div>

        {/* Branch Filter */}
        {branches.length > 0 && (
          <BranchSelect
            value={selectedBranch}
            onChange={(e) => setSelectedBranch(e.target.value)}
            style={{
              padding: '10px 32px 10px 14px',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border)',
              borderRadius: '6px',
              fontSize: '13px',
              fontWeight: 500,
              color: 'var(--text-primary)',
              cursor: 'pointer',
              outline: 'none',
              transition: 'all 0.2s ease'
            }}
            onFocus={(e) => {
              e.currentTarget.style.borderColor = 'var(--accent)';
            }}
            onBlur={(e) => {
              e.currentTarget.style.borderColor = 'var(--border)';
            }}
          >
            <option value="">All Branches</option>
            {branches.map(branch => (
              <option key={branch.id} value={branch.id.toString()}>
                {branch.name}
              </option>
            ))}
          </BranchSelect>
        )}
      </div>

      {/* Type & Priority Filter Pills */}
      <div style={{
        display: 'flex',
        gap: '16px',
        marginBottom: '24px',
        flexWrap: 'wrap'
      }}>
        {/* Type Pills */}
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--muted)' }}>Type:</span>
          {JOB_TYPES.map(type => (
            <button
              key={type}
              onClick={() => setSelectedType(type)}
              style={{
                padding: '8px 16px',
                background: selectedType === type ? 'var(--accent)' : 'var(--bg-secondary)',
                color: selectedType === type ? 'var(--on-accent, #fff)' : 'var(--text-primary)',
                border: selectedType === type ? '1px solid var(--accent)' : '1px solid var(--border)',
                borderRadius: '20px',
                fontSize: '13px',
                fontWeight: 500,
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                opacity: selectedType === type ? 1 : 0.8
              }}
              onMouseEnter={(e) => {
                if (selectedType !== type) {
                  e.currentTarget.style.borderColor = 'var(--accent)';
                  e.currentTarget.style.background = 'var(--bg-tertiary)';
                }
              }}
              onMouseLeave={(e) => {
                if (selectedType !== type) {
                  e.currentTarget.style.borderColor = 'var(--border)';
                  e.currentTarget.style.background = 'var(--bg-secondary)';
                }
              }}
            >
              {type}
            </button>
          ))}
        </div>

        {/* Priority Pills */}
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--muted)' }}>Priority:</span>
          {PRIORITIES.map(priority => (
            <button
              key={priority}
              onClick={() => setSelectedPriority(priority)}
              style={{
                padding: '8px 16px',
                background: selectedPriority === priority ? 'var(--accent)' : 'var(--bg-secondary)',
                color: selectedPriority === priority ? 'var(--on-accent, #fff)' : 'var(--text-primary)',
                border: selectedPriority === priority ? '1px solid var(--accent)' : '1px solid var(--border)',
                borderRadius: '20px',
                fontSize: '13px',
                fontWeight: 500,
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                opacity: selectedPriority === priority ? 1 : 0.8
              }}
              onMouseEnter={(e) => {
                if (selectedPriority !== priority) {
                  e.currentTarget.style.borderColor = 'var(--accent)';
                  e.currentTarget.style.background = 'var(--bg-tertiary)';
                }
              }}
              onMouseLeave={(e) => {
                if (selectedPriority !== priority) {
                  e.currentTarget.style.borderColor = 'var(--border)';
                  e.currentTarget.style.background = 'var(--bg-secondary)';
                }
              }}
            >
              {priority}
            </button>
          ))}
        </div>
      </div>

      {filteredJobs.length > 0 ? (
        <div style={{
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border)',
          borderRadius: '8px',
          overflow: 'hidden'
        }}>
          {/* Table Header */}
          <div className="rsp-grid-head" data-rsp-keep style={{
            display: 'grid',
            gridTemplateColumns: '1.4fr 1.2fr 1fr 0.9fr 1fr 80px',
            gap: '12px',
            padding: '14px 20px',
            background: 'var(--bg-tertiary)',
            borderBottom: '1px solid var(--border)',
            fontWeight: 600,
            fontSize: '11px',
            textTransform: 'uppercase',
            letterSpacing: '0.6px',
            color: 'var(--muted)'
          }}>
            <div>Job Details</div>
            <div>Customer</div>
            <div>Branch</div>
            <div>Status</div>
            <div>Delivery</div>
            <div style={{ textAlign: 'center' }}>Actions</div>
          </div>

          {/* Table Rows */}
          {filteredJobs.map((job, idx) => {
            const statusColor = getStatusColor(job.status);
            return (
              <div role="button" tabIndex={0} key={idx} className="rsp-grid-row" data-rsp-keep
                onClick={() => handleJobClick(job.id)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleJobClick(job.id); } }}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1.4fr 1.2fr 1fr 0.9fr 1fr 80px',
                  gap: '12px',
                  padding: '14px 20px',
                  borderBottom: idx < workHistory.length - 1 ? '1px solid var(--border)' : 'none',
                  alignItems: 'center',
                  cursor: 'pointer',
                  transition: 'background-color 0.2s ease'
                }}
                onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--bg-hover, rgba(255,255,255,0.05))'}
                onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
              >
                {/* Job Details */}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent)', marginBottom: '4px', wordBreak: 'break-word' }}>
                    {job.job_number}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-primary)', wordBreak: 'break-word' }}>
                    {job.job_name}
                  </div>
                  {job.description && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                      {job.description.split(' | ').map((part, i) => {
                        const isColour = part.toLowerCase().startsWith('colour:') || part.toLowerCase().startsWith('color:');
                        const isNumbering = part.toLowerCase().startsWith('numbering:');
                        return (
                          <span key={i} style={{
                            fontSize: 10, padding: '2px 6px', borderRadius: 4, fontWeight: 500,
                            background: isColour ? 'var(--secondary)' : isNumbering ? 'var(--secondary)' : 'var(--secondary)',
                            color: isColour ? 'var(--destructive)' : isNumbering ? 'var(--primary)' : 'var(--muted-foreground)',
                            border: `1px solid ${isColour ? 'var(--warning)' : isNumbering ? 'var(--border)' : 'var(--secondary)'}`
                          }}>
                            {isColour && '🎨 '}{isNumbering && '🔢 '}{part}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Customer */}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-primary)', wordBreak: 'break-word' }}>
                    {job.customer_name || '—'}
                  </div>
                  {job.customer_mobile && (
                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                      {job.customer_mobile}
                    </div>
                  )}
                </div>

                {/* Branch */}
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                  {getBranchName(job.branch_id)}
                </div>

                {/* Status */}
                <div style={{
                  fontSize: 12,
                  fontWeight: 600,
                  padding: '6px 10px',
                  borderRadius: '4px',
                  background: statusColor.bg,
                  color: statusColor.text,
                  textTransform: 'capitalize',
                  textAlign: 'center',
                  width: 'fit-content'
                }}>
                  {job.status}
                </div>

                {/* Delivery */}
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                  {job.delivery_date ? new Date(job.delivery_date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: '2-digit' }) : 'Not Set'}
                </div>

                {/* Actions */}
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <button
                    style={{
                      background: 'var(--error)',
                      color: 'var(--on-accent)',
                      border: 'none',
                      borderRadius: '6px',
                      padding: '8px 12px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      fontSize: '14px',
                      transition: 'opacity 0.2s ease'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.opacity = '0.8'}
                    onMouseLeave={(e) => e.currentTarget.style.opacity = '1'}
                    title="View job details"
                  >
                    <FileText size={16} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div style={{
          background: 'var(--bg-secondary)',
          border: '1px dashed var(--border)',
          borderRadius: '8px',
          padding: '48px',
          textAlign: 'center'
        }}>
          <h3 style={{ fontSize: 16, fontWeight: 600, color: 'var(--muted)', margin: 0 }}>No jobs found</h3>
          <p style={{ fontSize: 13, color: 'var(--muted)', margin: '8px 0 0' }}>Try adjusting your filters or check back later for new assignments</p>
          
          {isOnline && workHistory.length === 0 && (
            <div style={{ marginTop: '24px' }}>
              <LoadingButton
                onClick={fetchDashboard}
                loading={loading}
                className="btn-primary"
                style={{
                  background: 'var(--accent)',
                  color: 'var(--on-accent)',
                  border: 'none',
                  borderRadius: '6px',
                  padding: '8px 16px',
                  fontSize: '14px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px'
                }}
              >
                <RefreshCw size={16} /> Sync Now
              </LoadingButton>
              <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: '8px' }}>
                If this is your first time, you may need to download your work history.
              </p>
            </div>
          )}
        </div>
      )}
    </PageContainer>
  );
};

export default OtherStaffDashboard;
