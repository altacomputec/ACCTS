import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
  Boxes,
  Cpu,
  CreditCard,
  FileText,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  Package,
  Repeat,
  Settings,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, setSessionToken } from './lib/api';
import type { AuthStatus, AuthUser, NavSection } from './types/platform';
import { AuthGate } from './components/AuthGate';
import { ExecutiveDashboard } from './components/ExecutiveDashboard';
import { CustomersModule } from './components/CustomersModule';
import { ModelsProductsModule } from './components/ModelsProductsModule';
import { KeysAndBillingModule } from './components/KeysAndBillingModule';
import { ForecastingPricingModule } from './components/ForecastingPricingModule';
import { ChurnFraudInfraModule } from './components/ChurnFraudInfraModule';
import { AgentsSupportReportsAdmin } from './components/AgentsSupportReportsAdmin';
import { CustomerPortal } from './components/CustomerPortal';
import { SecurityLayerModule } from './components/SecurityLayerModule';
import { RagKnowledgeModule } from './components/RagKnowledgeModule';

const INTERNAL_NAV: Array<{ id: NavSection; label: string; icon: any }> = [
  { id: 'executive', label: 'Executive Dashboard', icon: LayoutDashboard },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'models', label: 'AI Models & Providers', icon: Boxes },
  { id: 'products', label: 'Products & Pricing', icon: Package },
  { id: 'keys', label: 'Token & API Keys', icon: KeyRound },
  { id: 'subscriptions', label: 'Subscriptions', icon: Repeat },
  { id: 'billing', label: 'Billing & Finance', icon: CreditCard },
  { id: 'forecasting', label: 'Demand Forecasting', icon: TrendingUp },
  { id: 'pricing', label: 'Dynamic Pricing', icon: BarChart3 },
  { id: 'intelligence', label: 'Customer Intelligence', icon: Activity },
  { id: 'fraud', label: 'Fraud & Risk', icon: ShieldAlert },
  { id: 'infrastructure', label: 'GPU & Cloud Infra', icon: Cpu },
  { id: 'assistant', label: 'AI Business Assistant', icon: Bot },
  { id: 'rag', label: 'Knowledge & RAG', icon: BookOpen },
  { id: 'support', label: 'Support Center', icon: LifeBuoy },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'security', label: 'Security Layer', icon: ShieldCheck },
  { id: 'admin', label: 'Administration', icon: Settings },
];

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeNav, setActiveNav] = useState<NavSection>('executive');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [previewCustomers, setPreviewCustomers] = useState<Array<{ id: string; organization_name: string }>>([]);
  const [portalPreviewId, setPortalPreviewId] = useState<string>('cust_meridian');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    apiFetch<AuthStatus>('/auth/status')
      .then(setAuthStatus)
      .catch(() => setAuthStatus({ adminClaimed: false, envPasscodeConfigured: false, platformName: 'Stratum Cloud' }));
  }, []);

  useEffect(() => {
    if (user) {
      if (user.scope === 'customer') {
        setActiveNav('portal');
      } else {
        setActiveNav('executive');
        apiFetch('/customers')
          .then((res) => setPreviewCustomers(res.customers || []))
          .catch(() => {});
      }
    }
  }, [user]);

  const handleLogout = async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setSessionToken(null);
    setUser(null);
    apiFetch<AuthStatus>('/auth/status').then(setAuthStatus).catch(() => {});
  };

  if (!authStatus) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        Initializing Stratum Cloud...
      </div>
    );
  }

  if (!user) {
    return <AuthGate authStatus={authStatus} onAuthenticated={setUser} />;
  }

  const currentTitle =
    activeNav === 'portal'
      ? 'Customer Portal'
      : INTERNAL_NAV.find((n) => n.id === activeNav)?.label || 'Executive Dashboard';

  return (
    <div className="min-h-screen bg-[#F4F7FA] flex">
      {/* Deep Forest Green Sidebar derived from AACTS Green */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#14422B] text-emerald-50 flex flex-col transition-transform lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-3 border-b border-[#1F5D3D] flex items-center justify-between gap-2">
          <div className="bg-white rounded-lg px-2.5 py-1.5 flex items-center justify-center flex-1 overflow-hidden">
            <img
              src="/assets/aistudio/image_2b3d0558.png"
              alt="AACTS — Alta-Africom Cloud Technology Service"
              referrerPolicy="no-referrer"
              className="h-8 w-auto object-contain"
            />
          </div>
          <button onClick={() => setMobileMenuOpen(false)} className="lg:hidden text-emerald-100/80 hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
          {user.scope === 'internal' ? (
            <>
              {INTERNAL_NAV.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#0068B7] text-white shadow-sm'
                        : 'text-emerald-50/85 hover:text-white hover:bg-[#1D5639]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
              <div className="pt-3 mt-3 border-t border-[#1F5D3D]">
                <button
                  onClick={() => {
                    setActiveNav('portal');
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    activeNav === 'portal'
                      ? 'bg-[#3F8E5B] text-white'
                      : 'text-[#9EE0B6] hover:text-white hover:bg-[#1D5639]'
                  }`}
                >
                  <Users className="w-4 h-4 shrink-0" />
                  <span className="truncate">Customer Portal Preview</span>
                </button>
              </div>
            </>
          ) : (
            <button
              onClick={() => setActiveNav('portal')}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#0068B7] text-white"
            >
              <LayoutDashboard className="w-4 h-4 shrink-0" />
              <span>Customer Portal</span>
            </button>
          )}
        </nav>

        <div className="p-4 border-t border-[#1F5D3D] text-xs">
          <p className="font-medium text-white truncate">{user.fullName}</p>
          <p className="text-emerald-100/80 truncate mt-0.5">{user.roleName}</p>
          <button
            onClick={handleLogout}
            className="mt-3 w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 bg-[#1D5639] text-emerald-50 rounded-lg hover:bg-[#266D49] transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white border-b border-[#DCE5EF] px-6 py-3.5 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-[#0068B7] font-medium whitespace-nowrap">AACTS Cloud</span>
              <span className="text-slate-300">/</span>
              <h1 className="font-semibold text-[#0A1929] truncate">{currentTitle}</h1>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs shrink-0">
            <span className="hidden sm:inline text-slate-500">
              {user.email} · {user.roleName}
            </span>
            {user.scope === 'internal' && (
              <button
                onClick={() => setActiveNav('assistant')}
                className="px-3.5 py-1.5 bg-[#0068B7] text-white font-medium rounded-lg hover:bg-[#005291] transition-colors whitespace-nowrap shrink-0"
              >
                Ask AI Ops Agent
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">
          {activeNav === 'executive' && (
            <ExecutiveDashboard
              onSelectCustomer={(id) => {
                setSelectedCustomerId(id);
                setActiveNav('customers');
              }}
            />
          )}
          {activeNav === 'customers' && (
            <CustomersModule
              initialCustomerId={selectedCustomerId}
              onOpenPortalPreview={(id) => {
                setPortalPreviewId(id);
                setActiveNav('portal');
              }}
            />
          )}
          {activeNav === 'models' && <ModelsProductsModule mode="models" />}
          {activeNav === 'products' && <ModelsProductsModule mode="products" />}
          {activeNav === 'keys' && <KeysAndBillingModule mode="keys" />}
          {activeNav === 'subscriptions' && <KeysAndBillingModule mode="subscriptions" />}
          {activeNav === 'billing' && <KeysAndBillingModule mode="billing" />}
          {activeNav === 'forecasting' && <ForecastingPricingModule mode="forecasting" />}
          {activeNav === 'pricing' && <ForecastingPricingModule mode="pricing" />}
          {activeNav === 'intelligence' && <ChurnFraudInfraModule mode="intelligence" />}
          {activeNav === 'fraud' && <ChurnFraudInfraModule mode="fraud" />}
          {activeNav === 'infrastructure' && <ChurnFraudInfraModule mode="infrastructure" />}
          {activeNav === 'assistant' && <AgentsSupportReportsAdmin mode="assistant" />}
          {activeNav === 'rag' && <RagKnowledgeModule />}
          {activeNav === 'support' && <AgentsSupportReportsAdmin mode="support" />}
          {activeNav === 'reports' && <AgentsSupportReportsAdmin mode="reports" />}
          {activeNav === 'security' && <SecurityLayerModule />}
          {activeNav === 'admin' && <AgentsSupportReportsAdmin mode="admin" />}
          {activeNav === 'portal' && (
            <CustomerPortal
              customerId={user.scope === 'customer' ? user.customerId : portalPreviewId}
              isInternalPreview={user.scope === 'internal'}
              availableCustomers={previewCustomers}
              onChangePreviewCustomer={setPortalPreviewId}
            />
          )}
        </main>
      </div>
    </div>
  );
}
