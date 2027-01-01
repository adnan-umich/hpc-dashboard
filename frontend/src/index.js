import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import Licenses from './licenses';
import BT from './BT';
import ReFrame from './ReFrame';
import Shim from './Shim'
import CustomRoutePage from './CustomRoutePage';

import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import reportWebVitals from './reportWebVitals';

const root = ReactDOM.createRoot(document.getElementById('root'));

root.render(
  <React.StrictMode>
    <Router>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="licenses" element={<Licenses />} />
        <Route path="reframe" element={<ReFrame />} />
        <Route path="buildtest" element={<BT />} />
        <Route path="shim" element={<Shim />} />
        <Route path="*" element={<CustomRoutePage />} />
      </Routes>
    </Router>
  </React.StrictMode>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
