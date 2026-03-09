import React, { useState, useRef } from 'react';
import './App.css';
import IntersectionGrid from './components/IntersectionGrid';
import { BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

const COLORS = ['#58a6ff', '#3fb950', '#d29922', '#f85149'];
const DIRS = ['North', 'East', 'South', 'West'];

function App() {
  const [simData, setSimData] = useState({ 
    status: "WAITING", active_lane: 0, timer: 0, 
    densities: [0,0,0,0], lane_boxes: [[],[],[],[]], final_stats: null 
  });
  const [videoFiles, setVideoFiles] = useState([null, null, null, null]);
  const [isConnected, setIsConnected] = useState(false);
  const ws = useRef(null);

  const handleFile = (index, e) => {
    const newFiles = [...videoFiles];
    newFiles[index] = e.target.files[0];
    setVideoFiles(newFiles);
  };

  const startSimulation = async () => {
    if (videoFiles.includes(null)) return alert("Upload all 4 videos first.");
    const formData = new FormData();
    videoFiles.forEach((file, i) => formData.append(`lane${i+1}`, file));

    try {
      const res = await fetch("http://localhost:8000/upload", { method: "POST", body: formData });
      if (res.ok) {
        ws.current = new WebSocket('ws://localhost:8000');
        ws.current.onopen = () => setIsConnected(true);
        ws.current.onmessage = (event) => {
          const data = JSON.parse(event.data);
          setSimData(data);
          if (data.status === "SIMULATION_COMPLETE") ws.current.close();
        };
        ws.current.onclose = () => setIsConnected(false);
      }
    } catch (err) { alert("Upload failed. Ensure backend is running."); }
  };

  // Helper to format data for Recharts
  const getChartData = () => {
    if (!simData.final_stats) return [];
    return DIRS.map((dir, i) => ({
      name: dir,
      value: simData.final_stats.total_vehicles[i]
    }));
  };

  // Helper to find the critical lane
  const getCriticalLane = () => {
    if (!simData.final_stats) return null;
    const maxVal = Math.max(...simData.final_stats.total_vehicles);
    const maxIdx = simData.final_stats.total_vehicles.indexOf(maxVal);
    return { name: DIRS[maxIdx], val: maxVal };
  };

  return (
    <div className="dashboard">
      <div className="sidebar">
        <h1 className="brand">🚦 CityPulse-X</h1>
        <div className="card">
          <small>SYSTEM STATUS</small><br/>
          <strong style={{ color: isConnected ? '#3fb950' : '#d29922' }}>{simData.status}</strong>
        </div>
        {!isConnected && simData.status !== "SIMULATION_COMPLETE" && (
          <div className="card">
            <h3>Feed Config</h3>
            {DIRS.map((dir, i) => (
              <div key={dir} className="upload-group">
                <label>{dir}</label>
                <input type="file" onChange={(e) => handleFile(i, e)} />
              </div>
            ))}
          </div>
        )}
        <button className="btn btn-primary" onClick={simData.status === "SIMULATION_COMPLETE" ? () => window.location.reload() : startSimulation} disabled={isConnected}>
          {simData.status === "SIMULATION_COMPLETE" ? "RESET" : "START ENGINE"}
        </button>
      </div>

      <div className="main-stage">
        {simData.status === "SIMULATION_COMPLETE" ? (
          <div className="stats-overlay">
            
            {/* Critical Priority Block */}
            <div className="critical-box">
                <h4>🏆 Critical Priority Direction</h4>
                <h1 className="critical-text">{getCriticalLane()?.name.toUpperCase()}</h1>
                <p>{getCriticalLane()?.val} vehicles detected • <span className="red-text">Highest Traffic Volume</span></p>
            </div>

            <div className="charts-row">
              {/* Bar Chart */}
              <div className="chart-card">
                <h3>Vehicle Count by Direction</h3>
                <ResponsiveContainer width="100%" height={250}>
                  <BarChart data={getChartData()}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#333" vertical={false} />
                    <XAxis dataKey="name" stroke="#888" />
                    <YAxis stroke="#888" />
                    <Tooltip contentStyle={{backgroundColor: '#111', borderColor: '#333'}} />
                    <Bar dataKey="value" fill="#58a6ff" />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Pie Chart */}
              <div className="chart-card">
                <h3>Traffic Share Distribution</h3>
                <ResponsiveContainer width="100%" height={250}>
                  <PieChart>
                    <Pie data={getChartData()} cx="50%" cy="50%" innerRadius={0} outerRadius={80} dataKey="value" label={({name, percent}) => `${name} ${(percent * 100).toFixed(1)}%`}>
                      {getChartData().map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{backgroundColor: '#111', borderColor: '#333'}} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Vehicle Classification Matrix */}
            <div className="table-card">
              <h3>🚗 Vehicle Classification Matrix</h3>
              <table className="custom-table">
                <thead>
                  <tr>
                    <th></th>
                    {DIRS.map(d => <th key={d}>{d}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {Object.keys(simData.final_stats.class_matrix).map(vehicle => (
                    <tr key={vehicle}>
                      <td style={{textTransform: 'capitalize'}}>{vehicle}</td>
                      {simData.final_stats.class_matrix[vehicle].map((val, i) => (
                         <td key={i}>{val}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* AI-Optimized Signal Timings */}
            <div className="table-card">
              <h3>⏱️ AI-Optimized Signal Timings</h3>
              <p style={{color: '#888', marginBottom: '15px', fontSize: '12px'}}>Emergency vehicles receive 35-second priority clearance</p>
              <table className="custom-table">
                <thead>
                  <tr>
                    <th>Direction</th>
                    <th>Green Time (sec)</th>
                    <th>Emergency Detection</th>
                  </tr>
                </thead>
                <tbody>
                  {DIRS.map((dir, i) => (
                    <tr key={dir}>
                      <td><strong>{dir}</strong></td>
                      <td>
                         <div className="progress-bar-container">
                           <div className="progress-bar" style={{width: `${(simData.final_stats.green_times[i]/60)*100}%`, backgroundColor: simData.final_stats.emergencies[i] > 0 ? '#ff4444' : '#3fb950'}}></div>
                           <span className="progress-val">{simData.final_stats.green_times[i]}</span>
                         </div>
                      </td>
                      <td style={{color: simData.final_stats.emergencies[i] > 0 ? '#ff4444' : '#888'}}>
                        {simData.final_stats.emergencies[i] > 0 ? 'Detected' : 'None'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

          </div>
        ) : (
          <IntersectionGrid simData={simData} videoFiles={videoFiles} />
        )}
      </div>
    </div>
  );
}

export default App;