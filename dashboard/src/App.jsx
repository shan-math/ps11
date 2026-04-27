import React, { useState, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar } from 'recharts';
import { ShieldAlert, Activity, Globe, CheckCircle } from 'lucide-react';
import axios from 'axios';

const Dashboard = () => {
  const [logs, setLogs] = useState([]);
  const CLOUD_URL = "https://cloud-brain.onrender.com//logs"; // Add a /logs endpoint to FastAPI

  useEffect(() => {
    const fetchData = async () => {
      try {
        const res = await axios.get(CLOUD_URL);
        setLogs(res.data.reverse()); // Show latest first
      } catch (err) {
        console.error("Cloud offline");
      }
    };
    const interval = setInterval(fetchData, 3000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="min-h-screen bg-slate-900 text-white p-8">
      {/* Header */}
      <div className="flex justify-between items-center mb-8">
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <ShieldAlert className="text-red-500" /> PS11: Sentinel Fraud Engine
        </h1>
        <div className="flex gap-4">
          <div className="bg-slate-800 p-3 rounded-lg border border-slate-700">
            <p className="text-xs text-slate-400">Project Status</p>
            <p className="text-green-400 font-mono">EVA: CPI 1.12 (Ahead)</p>
          </div>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        <StatCard icon={<Activity />} title="Live Edge Nodes" value="2 Online" color="text-blue-400" />
        <StatCard icon={<Globe />} title="Total Transactions" value={logs.length} color="text-purple-400" />
        <StatCard icon={<ShieldAlert />} title="Fraud Blocked" value={logs.filter(l => l.verdict === "REJECT").length} color="text-red-400" />
        <StatCard icon={<CheckCircle />} title="Cloud Uptime" value="99.9%" color="text-green-400" />
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
        <div className="bg-slate-800 p-6 rounded-xl border border-slate-700">
          <h3 className="mb-4 font-semibold text-slate-300">Transaction Velocity</h3>
          <ResponsiveContainer width="100%" height={250}>
            <LineChart data={logs.slice(0, 10)}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
              <XAxis dataKey="timestamp" hide />
              <YAxis stroke="#94a3b8" />
              <Tooltip contentStyle={{backgroundColor: '#1e293b', border: 'none'}} />
              <Line type="monotone" dataKey="amount" stroke="#8b5cf6" strokeWidth={3} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        
        {/* Real-time Table */}
        <div className="bg-slate-800 p-6 rounded-xl border border-slate-700 overflow-hidden">
          <h3 className="mb-4 font-semibold text-slate-300">Edge Monitoring Feed</h3>
          <div className="overflow-y-auto h-[250px]">
            <table className="w-full text-left text-sm">
              <thead className="text-slate-500 sticky top-0 bg-slate-800">
                <tr>
                  <th className="pb-2">Branch</th>
                  <th className="pb-2">Amount</th>
                  <th className="pb-2">Verdict</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log, i) => (
                  <tr key={i} className="border-t border-slate-700">
                    <td className="py-2">{log.branch_location}</td>
                    <td className="py-2">₹{log.amount}</td>
                    <td className={`py-2 font-bold ${log.verdict === 'REJECT' ? 'text-red-400' : 'text-green-400'}`}>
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

const StatCard = ({ icon, title, value, color }) => (
  <div className="bg-slate-800 p-4 rounded-xl border border-slate-700">
    <div className={`mb-2 ${color}`}>{icon}</div>
    <p className="text-slate-400 text-sm">{title}</p>
    <p className="text-2xl font-bold">{value}</p>
  </div>
);

export default Dashboard;