// All routes. Each page gets its own error boundary via `errorElement`.
import { Navigate, createBrowserRouter, RouterProvider } from 'react-router-dom';
import Layout from '@/components/Layout.jsx';
import RouteError from '@/components/RouteError.jsx';
import ProtectedRoute from '@/auth/ProtectedRoute.jsx';
import LoginPage from '@/auth/LoginPage.jsx';
import SignupPage from '@/auth/SignupPage.jsx';
import AuthCallbackPage from '@/auth/AuthCallbackPage.jsx';
import LandingPage from '@/marketing/LandingPage.jsx';
import CreatePage from '@/pages/CreatePage.jsx';
import PortraitsPage from '@/pages/PortraitsPage.jsx';
import PortraitPage from '@/pages/PortraitPage.jsx';
import CheckoutPage from '@/pages/CheckoutPage.jsx';
import OrderConfirmationPage from '@/pages/OrderConfirmationPage.jsx';
import AdminPage from '@/pages/AdminPage.jsx';
import NotFoundPage from '@/pages/NotFoundPage.jsx';

const page = (path, element) => ({ path, element, errorElement: <RouteError /> });

const router = createBrowserRouter([
  {
    element: <Layout />,
    errorElement: <RouteError />,
    children: [
      page('/', <LandingPage />),
      page('/signup', <SignupPage />),
      page('/login', <LoginPage />),
      page('/auth/callback', <AuthCallbackPage />),
      page('/create', <CreatePage />),
      page('/portraits', <PortraitsPage />),
      page('/portraits/:id', <PortraitPage />),
      page('/checkout/:portraitId', <CheckoutPage />),
      page('/orders/:orderNumber', <OrderConfirmationPage />),
      page('/admin', <ProtectedRoute><AdminPage /></ProtectedRoute>),
      page('/account', <Navigate to="/portraits" replace />),
      page('*', <NotFoundPage />),
    ],
  },
]);

export default function App() {
  return <RouterProvider router={router} />;
}
