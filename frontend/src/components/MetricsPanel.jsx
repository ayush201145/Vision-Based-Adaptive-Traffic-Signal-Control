import React from 'react';

const MetricsPanel = ({ data }) => {
    return (
        <div style={{ textAlign: 'center', marginBottom: '20px' }}>
            <h3 style={{ color: '#007BFF' }}>Environment: {data.weather} | Dynamic Max Time Constraint: {data.g_max_constraint}s</h3>
            {data.status === "EMERGENCY_OVERRIDE" && (
                <h2 style={{ color: 'red', padding: '10px', background: '#ffebee', borderRadius: '8px' }}>
                    🚨 ABSOLUTE EMERGENCY PRE-EMPTION ACTIVE 🚨
                </h2>
            )}
        </div>
    );
};
export default MetricsPanel;