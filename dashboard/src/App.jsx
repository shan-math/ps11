import React, { useState, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import axios from 'axios';
import './App.css';

// Inside App.jsx - Dashboard Component
const Dashboard = () => {
  const [logs, setLogs] = useState([]);
  
  // Point to the FastAPI Cloud Brain which manages MongoDB logs
  const CLOUD_URL = window.location.hostname === 'localhost' 
    ? "http://localhost:8000/logs" 
    : "https://cloud-brain.onrender.com/logs";

  useEffect(() => {
    const fetchData = async () => {
      try {
        const res = await axios.get(CLOUD_URL);
        setLogs(res.data);
      } catch (err) {
        console.error("Cloud Brain connection failed:", err.message);
      }
    };

    const interval = setInterval(fetchData, 3000);
    return () => clearInterval(interval);
  }, []);

  // ... rest of your return statement

  return (
    <div className="container">
      
      {/* Header */}
      <div className="header">
        <h1 className="title">🛡️ PS11: Sentinel Fraud Engine</h1>
        <div className="status-box">
          <p>Project Status</p>
          <p className="status-text">EVA: CPI 1.12 (Ahead)</p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid">
        <StatCard title="Live Edge Nodes" value="2 Online" color="blue" />
        <StatCard title="Total Transactions" value={logs.length} color="purple" />
        <StatCard title="Fraud Blocked" value={logs.filter(l => l.verdict === "REJECT").length} color="red" />
        <StatCard title="Cloud Uptime" value="99.9%" color="green" />
      </div>

      {/* Charts + Table */}
      <div className="section">

        {/* Chart */}
        <div className="box">
          <h3>Transaction Velocity</h3>
          <ResponsiveContainer width="100%" height={250}>
            <LineChart data={logs.slice(0, 10)}>
              <CartesianGrid stroke="#334155" />
              <XAxis dataKey="timestamp" hide />
              <YAxis />
              <Tooltip />
              <Line type="monotone" dataKey="amount" stroke="#8b5cf6" />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Table */}
        <div className="box">
          <h3>Edge Monitoring Feed</h3>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Branch</th>
                  <th>Amount</th>
                  <th>Verdict</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log, i) => (
                  <tr key={i}>
                    <td>{log.branch_location}</td>
                    <td>₹{log.amount}</td>
                    <td className={log.verdict === "REJECT" ? "red" : "green"}>
                      {log.verdict}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

      </div>
    </div>
  );
};

const StatCard = ({ title, value, color }) => (
  <div className="card">
    <p className="card-title">{title}</p>
    <p className={`card-value ${color}`}>{value}</p>
  </div>
);

export default Dashboard;