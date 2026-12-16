import { Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AdminDesktopGate } from '../components/admin/AdminDesktopGate';
import { AdminLayout } from '../components/admin/AdminLayout';
import { useAdminPortalData } from '../hooks/useAdminPortalData';
import { AdminOverviewPage } from './admin/AdminOverviewPage';
import { AdminChantiersPage } from './admin/AdminChantiersPage';
import { AdminPlanningMatrixPage } from './admin/AdminPlanningMatrixPage';
import { AdminHoursPage } from './admin/AdminHoursPage';
import { AdminAnomaliesPage } from './admin/AdminAnomaliesPage';
import { AdminEmployeesPage } from './admin/AdminEmployeesPage';

function AdminPortalContent() {
  const data = useAdminPortalData();

  if (data.loading) {
    return (
      <div className="min-h-screen bg-craie dark:bg-[#0F1716] flex flex-col items-center justify-center p-8 text-foret dark:text-[#EDF2F0]">
        <Loader2 className="w-8 h-8 animate-spin text-terracotta dark:text-[#E38D69] mb-3" />
        <p className="text-sm font-bold">Chargement du portail gestion PC...</p>
      </div>
    );
  }

  return (
    <Routes>
      <Route
        element={
          <AdminLayout
            anomaliesCount={data.recentAnomalies.length}
            syncing={data.syncing}
            onSyncNow={() => void data.refreshAll()}
          />
        }
      >
        <Route
          index
          element={
            <AdminOverviewPage
              profiles={data.profiles}
              chantiers={data.chantiers}
              affectations={data.affectations}
              pointages={data.pointages}
              anomalies={data.recentAnomalies}
              isDemo={data.isDemo}
              onRefresh={data.refreshLocal}
            />
          }
        />
        <Route
          path="chantiers"
          element={
            <AdminChantiersPage
              chantiers={data.chantiers}
              profiles={data.profiles}
              affectations={data.affectations}
              pointages={data.pointages}
              documents={data.documents}
              onRefresh={data.refreshLocal}
            />
          }
        />
        <Route
          path="planning"
          element={
            <AdminPlanningMatrixPage
              profiles={data.profiles}
              chantiers={data.chantiers}
              affectations={data.affectations}
              onRefresh={data.refreshLocal}
            />
          }
        />
        <Route
          path="heures"
          element={
            <AdminHoursPage
              profiles={data.profiles}
              chantiers={data.chantiers}
              affectations={data.affectations}
              pointages={data.pointages}
              isDemo={data.isDemo}
              onChangeDateRange={data.setPointagesDateRange}
              onEnsureDateRange={data.ensurePointagesDateRange}
              onRefresh={data.refreshLocal}
            />
          }
        />
        <Route
          path="anomalies"
          element={
            <AdminAnomaliesPage
              profiles={data.profiles}
              chantiers={data.chantiers}
              affectations={data.affectations}
              pointages={data.pointages}
              isDemo={data.isDemo}
              onChangeDateRange={data.setPointagesDateRange}
              onRefresh={data.refreshLocal}
            />
          }
        />
        <Route
          path="equipe"
          element={
            <AdminEmployeesPage
              currentUser={data.currentUser}
              profiles={data.profiles}
              chantiers={data.chantiers}
              affectations={data.affectations}
              pointages={data.pointages}
              isDemo={data.isDemo}
              onChangeDateRange={data.setPointagesDateRange}
              onEnsureDateRange={data.ensurePointagesDateRange}
              onRefresh={data.refreshLocal}
            />
          }
        />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
    </Routes>
  );
}

export function AdminPortal() {
  return (
    <AdminDesktopGate>
      <AdminPortalContent />
    </AdminDesktopGate>
  );
}
