import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Show, SignIn, SignUp } from "@clerk/react";
import ClerkAuthProvider from "@/components/auth/ClerkAuthProvider";
import { MemberProvider, useMember, isAdmin } from "@/components/MemberProvider";
import { Layout } from "@/components/Layout";
import { Toaster } from "@/components/ui/sonner";
import { AuthShell } from "@/pages/AuthShell";
import Pending from "@/pages/Pending";
import Dashboard from "@/pages/Dashboard";
import Devices from "@/pages/Devices";
import DeviceDetail from "@/pages/DeviceDetail";
import Tokens from "@/pages/Tokens";
import Webhooks from "@/pages/Webhooks";
import Workflows from "@/pages/AIFlow";
import AISettings from "@/pages/AISettings";
import Inbox from "@/pages/Inbox";
import Logs from "@/pages/Logs";
import Users from "@/pages/Users";
import CalendarPage from "@/pages/Calendar";
import Ratecard from "@/pages/Ratecard";
import AIAgents from "@/pages/AIAgents";
import Usage from "@/pages/Usage";
import Backup from "@/pages/Backup";

const AdminOnly = ({ children }) => (isAdmin(useMember()) ? children : <Navigate to="/inbox" replace />);

function RoleRoutes() {
  const member = useMember();
  if (member.role === "pending") return <Pending />;
  const admin = isAdmin(member);
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Navigate to={admin ? "/dashboard" : "/inbox"} replace />} />
        <Route path="/inbox" element={<Inbox />} />
        <Route path="/dashboard" element={<AdminOnly><Dashboard /></AdminOnly>} />
        <Route path="/devices" element={<AdminOnly><Devices /></AdminOnly>} />
        <Route path="/devices/:id" element={<AdminOnly><DeviceDetail /></AdminOnly>} />
        <Route path="/tokens" element={<AdminOnly><Tokens /></AdminOnly>} />
        <Route path="/webhooks" element={<AdminOnly><Webhooks /></AdminOnly>} />
        <Route path="/workflows" element={<AdminOnly><Workflows /></AdminOnly>} />
        <Route path="/ai-settings" element={<AdminOnly><AISettings /></AdminOnly>} />
        <Route path="/logs" element={<AdminOnly><Logs /></AdminOnly>} />
        <Route path="/users" element={<AdminOnly><Users /></AdminOnly>} />
        <Route path="/calendar" element={<AdminOnly><CalendarPage /></AdminOnly>} />
        <Route path="/ratecard" element={<AdminOnly><Ratecard /></AdminOnly>} />
        <Route path="/ai-agents" element={<AdminOnly><AIAgents /></AdminOnly>} />
        <Route path="/usage" element={<AdminOnly><Usage /></AdminOnly>} />
        <Route path="/backup" element={<AdminOnly><Backup /></AdminOnly>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

function Protected() {
  return (
    <>
      <Show when="signed-in"><MemberProvider><RoleRoutes /></MemberProvider></Show>
      <Show when="signed-out"><Navigate to="/sign-in" replace /></Show>
    </>
  );
}

function App() {
  return (
    <div className="dark-app min-h-screen bg-[#0A0F1C]">
    <BrowserRouter>
      <ClerkAuthProvider>
        <Routes>
          <Route path="/sign-in/*" element={<AuthShell><SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" withSignUp /></AuthShell>} />
          <Route path="/sign-up/*" element={<AuthShell><SignUp routing="path" path="/sign-up" signInUrl="/sign-in" /></AuthShell>} />
          <Route path="/*" element={<Protected />} />
        </Routes>
        <Toaster position="top-right" richColors theme="dark" />
      </ClerkAuthProvider>
    </BrowserRouter>
    </div>
  );
}

export default App;
