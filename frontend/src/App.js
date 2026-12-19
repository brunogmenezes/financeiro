import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import LandingPage from './pages/LandingPage';
import Login from './pages/Login';
import ResetPassword from './pages/ResetPassword';
import Dashboard from './pages/Dashboard';
import Contas from './pages/Contas';
import Lancamentos from './pages/Lancamentos';
import Logs from './pages/Logs';
import LogsEnvios from './pages/LogsEnvios';
import Categorias from './pages/Categorias';
import Manager from './pages/Manager';
import Assinatura from './pages/Assinatura';
import Lembretes from './pages/Lembretes';
import Suporte from './pages/Suporte';

import Layout from './components/Layout';

function App() {
  const isAuthenticated = () => {
    return localStorage.getItem('token') !== null;
  };

  const isAdmin = () => {
    const user = JSON.parse(localStorage.getItem('user') || '{}');
    return user.is_admin === true;
  };

  const PrivateRoute = ({ children }) => {
    return isAuthenticated() ? children : <Navigate to="/login" />;
  };

  const AdminRoute = ({ children }) => {
    return isAuthenticated() && isAdmin() ? children : <Navigate to={isAuthenticated() ? '/dashboard' : '/login'} />;
  };

  const UserRoute = ({ children }) => {
    return isAuthenticated() && !isAdmin() ? children : <Navigate to={isAuthenticated() ? '/manager' : '/login'} />;
  };

  return (
    <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<Login initialMode="login" />} />
        <Route path="/cadastro" element={<Login initialMode="register" />} />
        <Route path="/redefinir-senha" element={<ResetPassword />} />
        
        {/* Rotas com Sidebar */}
        <Route element={<Layout />}>
          <Route path="/dashboard" element={
            <UserRoute>
              <Dashboard />
            </UserRoute>
          } />
          <Route path="/contas" element={
            <UserRoute>
              <Contas />
            </UserRoute>
          } />
          <Route path="/lancamentos" element={
            <UserRoute>
              <Lancamentos />
            </UserRoute>
          } />
          <Route path="/lembretes" element={
            <UserRoute>
              <Lembretes />
            </UserRoute>
          } />
          <Route path="/logs" element={
            <PrivateRoute>
              <Logs />
            </PrivateRoute>
          } />

          <Route path="/logs-envios" element={
            <AdminRoute>
              <LogsEnvios />
            </AdminRoute>
          } />

          <Route path="/categorias" element={
            <PrivateRoute>
              <Categorias />
            </PrivateRoute>
          } />
          <Route path="/manager" element={
            <AdminRoute>
              <Manager />
            </AdminRoute>
          } />
          <Route path="/assinatura" element={
            <UserRoute>
              <Assinatura />
            </UserRoute>
          } />
          <Route path="/suporte" element={
            <UserRoute>
              <Suporte />
            </UserRoute>
          } />
        </Route>
      </Routes>
    </Router>
  );
}

export default App;
