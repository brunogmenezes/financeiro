import React from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import PwaInstallBanner from './PwaInstallBanner';
import './Layout.css';

function Layout() {
  return (
    <div className="app-layout">
      <Sidebar />
      <main className="main-content">
        <PwaInstallBanner />
        <Outlet />
      </main>
    </div>
  );
}

export default Layout;
