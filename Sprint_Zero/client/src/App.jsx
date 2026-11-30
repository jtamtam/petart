// All routes. Each page gets its own error boundary via `errorElement`.
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import RouteError from './components/RouteError.jsx';
import ProtectedRoute from './auth/ProtectedRoute.jsx';
import LoginPage from './auth/LoginPage.jsx';
import SignupPage from './auth/SignupPage.jsx';
import LandingPage from './marketing/LandingPage.jsx';
import CreatePage from './pages/CreatePage.jsx';
import CheckoutPage from './pages/CheckoutPage.jsx';
import OrderConfirmationPage from './pages/OrderConfirmationPage.jsx';
import AccountPage from './pages/AccountPage.jsx';
import AdminPage from './pages/AdminPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';

const page = (path, element) => ({ path, element, errorElement: <RouteError /> });

const router = createBrowserRouter([
  {
    element: <Layout />,
    errorElement: <RouteError />,
    children: [
      page('/', <LandingPage />),
      page('/login', <LoginPage />),
      page('/signup', <SignupPage />),
      page('/create', <CreatePage />),
      page('/checkout/:portraitId', <CheckoutPage />),
      page('/orders/:orderNumber', <OrderConfirmationPage />),
      page('/account', <ProtectedRoute><AccountPage /></ProtectedRoute>),
      page('/admin', <ProtectedRoute><AdminPage /></ProtectedRoute>),
      page('*', <NotFoundPage />),
    ],
  },
]);

export default function App() {
  return <RouterProvider router={router} />;
}
