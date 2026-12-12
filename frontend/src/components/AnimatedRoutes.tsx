import { Routes, Route } from "react-router-dom";
import { Suspense, ReactNode } from "react";
import { ProtectedRoute, PublicRoute } from "./ProtectedRoute";
import { lazyWithRetry } from "../utils/lazyWithRetry";
import { OptionalRoute } from "./OptionalRoute";
import ErrorBoundary from "./ErrorBoundary";

const UserLayout = lazyWithRetry(() => import("../layouts/UserLayout"));
const DriverLayout = lazyWithRetry(() => import("../layouts/DriverLayout"));
const AdminLayout = lazyWithRetry(() => import("../layouts/AdminLayout"));
const RoleLayout = lazyWithRetry(() => import("../layouts/RoleLayout"));
const SearchLayout = lazyWithRetry(() => import("../layouts/SearchLayout"));
const LandingPage = lazyWithRetry(() => import("../pages/LandingPage"));
const UserLoginPage = lazyWithRetry(() => import("../pages/UserLoginPage"));
const UserRegisterPage = lazyWithRetry(() => import("../pages/UserRegisterPage"));
const DriverLoginPage = lazyWithRetry(() => import("../pages/DriverLoginPage"));
const DriverRegisterPage = lazyWithRetry(() => import("../pages/DriverRegisterPage"));
const AdminLoginPage = lazyWithRetry(() => import("../pages/AdminLoginPage"));
const CompleteUserProfile = lazyWithRetry(() => import("../pages/CompleteUserProfile"));
const CompleteDriverProfile = lazyWithRetry(() => import("../pages/CompleteDriverProfile"));
const DriverSearchPage = lazyWithRetry(() => import("../pages/DriverSearchPage"));
const DriverProfilePage = lazyWithRetry(() => import("../pages/DriverProfilePage"));
const BookingsPage = lazyWithRetry(() => import("../pages/BookingsPage"));
const BookingDetailPage = lazyWithRetry(() => import("../pages/BookingDetailPage"));
const UserProfilePage = lazyWithRetry(() => import("../pages/UserProfilePage"));
const FavoritesPage = lazyWithRetry(() => import("../pages/FavoritesPage"));
const MessagesPage = lazyWithRetry(() => import("../pages/MessagesPage"));
const DriverDashboard = lazyWithRetry(() => import("../pages/DriverDashboard"));
const DriverProfileEdit = lazyWithRetry(() => import("../pages/DriverProfileEdit"));
const DriverBookingsPage = lazyWithRetry(() => import("../pages/DriverBookingsPage"));
const AdminDashboard = lazyWithRetry(() => import("../pages/AdminDashboard"));
const AdminDriversPage = lazyWithRetry(() => import("../pages/AdminDriversPage"));
const AdminUsersPage = lazyWithRetry(() => import("../pages/AdminUsersPage"));
const AdminBookingsPage = lazyWithRetry(() => import("../pages/AdminBookingsPage"));
const AdminOperationsPage = lazyWithRetry(() => import("../pages/AdminOperationsPage"));
const ForgotPasswordPage = lazyWithRetry(() => import("../pages/ForgotPasswordPage"));
const ResetPasswordPage = lazyWithRetry(() => import("../pages/ResetPasswordPage"));
const VerifyEmailPage = lazyWithRetry(() => import("../pages/VerifyEmailPage"));
const NotFoundPage = lazyWithRetry(() => import("../pages/NotFoundPage"));
const WalletPage = lazyWithRetry(() => import("../pages/WalletPage"));
const CorporateFleetPage = lazyWithRetry(() => import("../pages/CorporateFleetPage"));

const PageLoader = () => (
  <div className="h-full w-full flex items-center justify-center min-h-[50vh]">
    <div className="w-7 h-7 rounded-full border-2 border-slate-200 dark:border-slate-700 border-t-blue-600 animate-spin" />
  </div>
);

const PageWrapper = ({ children }: { children: ReactNode }) => (
  <ErrorBoundary>
    <Suspense fallback={<PageLoader />}>{children}</Suspense>
  </ErrorBoundary>
);

export default function AnimatedRoutes() {
  return (
    <Routes>
      <Route path="/" element={<PageWrapper><LandingPage /></PageWrapper>} />

      <Route path="/user/login" element={<PublicRoute><PageWrapper><UserLoginPage /></PageWrapper></PublicRoute>} />
      <Route path="/user/register" element={<PublicRoute><PageWrapper><UserRegisterPage /></PageWrapper></PublicRoute>} />
      <Route path="/driver/login" element={<PublicRoute><PageWrapper><DriverLoginPage /></PageWrapper></PublicRoute>} />
      <Route path="/driver/register" element={<PublicRoute><PageWrapper><DriverRegisterPage /></PageWrapper></PublicRoute>} />
      <Route path="/admin/login" element={<PageWrapper><AdminLoginPage /></PageWrapper>} />
      <Route path="/forgot-password" element={<PageWrapper><ForgotPasswordPage /></PageWrapper>} />
      <Route path="/reset-password/:token" element={<PageWrapper><ResetPasswordPage /></PageWrapper>} />
      <Route path="/verify-email" element={<PageWrapper><VerifyEmailPage /></PageWrapper>} />
      <Route path="/verify-email/:token" element={<PageWrapper><VerifyEmailPage /></PageWrapper>} />

      <Route element={<OptionalRoute allowedRole={["user", "admin"]} />}>
        <Route element={<SearchLayout />}>
          <Route path="/drivers" element={<PageWrapper><DriverSearchPage /></PageWrapper>} />
          <Route path="/drivers/:id" element={<PageWrapper><DriverProfilePage /></PageWrapper>} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute allowedRole="user" />}>
        <Route element={<UserLayout />}>
          <Route path="/complete-profile" element={<PageWrapper><CompleteUserProfile /></PageWrapper>} />
          <Route path="/bookings" element={<PageWrapper><BookingsPage /></PageWrapper>} />
          <Route path="/favorites" element={<PageWrapper><FavoritesPage /></PageWrapper>} />
          <Route path="/corporate" element={<PageWrapper><CorporateFleetPage /></PageWrapper>} />
          <Route path="/profile" element={<PageWrapper><UserProfilePage /></PageWrapper>} />
          <Route path="/wallet" element={<PageWrapper><WalletPage /></PageWrapper>} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute allowedRole={["user", "driver", "admin"]} />}>
        <Route element={<RoleLayout />}>
          <Route path="/bookings/:id" element={<PageWrapper><BookingDetailPage /></PageWrapper>} />
          <Route path="/messages" element={<PageWrapper><MessagesPage /></PageWrapper>} />
          <Route path="/messages/:conversationId" element={<PageWrapper><MessagesPage /></PageWrapper>} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute allowedRole="driver" />}>
        <Route element={<DriverLayout />}>
          <Route path="/driver/complete-profile" element={<PageWrapper><CompleteDriverProfile /></PageWrapper>} />
          <Route path="/driver/dashboard" element={<PageWrapper><DriverDashboard /></PageWrapper>} />
          <Route path="/driver/bookings" element={<PageWrapper><DriverBookingsPage /></PageWrapper>} />
          <Route path="/driver/profile" element={<PageWrapper><DriverProfileEdit /></PageWrapper>} />
          <Route path="/driver/wallet" element={<PageWrapper><WalletPage /></PageWrapper>} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute allowedRole="admin" />}>
        <Route element={<AdminLayout />}>
          <Route path="/admin/dashboard" element={<PageWrapper><AdminDashboard /></PageWrapper>} />
          <Route path="/admin/drivers" element={<PageWrapper><AdminDriversPage /></PageWrapper>} />
          <Route path="/admin/users" element={<PageWrapper><AdminUsersPage /></PageWrapper>} />
          <Route path="/admin/bookings" element={<PageWrapper><AdminBookingsPage /></PageWrapper>} />
          <Route path="/admin/operations" element={<PageWrapper><AdminOperationsPage /></PageWrapper>} />
        </Route>
      </Route>

      <Route path="*" element={<PageWrapper><NotFoundPage /></PageWrapper>} />
    </Routes>
  );
}
