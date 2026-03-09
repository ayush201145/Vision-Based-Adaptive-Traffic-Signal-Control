import React, { useEffect, useRef, useMemo } from 'react';

const IntersectionGrid = ({ simData, videoFiles }) => {
    const refs = [useRef(null), useRef(null), useRef(null), useRef(null)];
    
    const urls = useMemo(() => {
        return videoFiles.map(f => f ? URL.createObjectURL(f) : null);
    }, [videoFiles]);

    useEffect(() => {
        refs.forEach((ref, i) => {
            if (ref.current) {
                if (simData.active_lane === i && simData.status !== "WAITING") {
                    ref.current.play().catch(()=>0);
                } else {
                    ref.current.pause();
                }
            }
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [simData.active_lane, simData.status]);

    return (
        <div className="grid-container" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px', padding: '15px', height: '100%' }}>
            {refs.map((ref, i) => {
                const isActive = simData?.active_lane === i;
                const timer = simData?.timer || 0;
                const boxes = simData?.lane_boxes?.[i] || [];

                return (
                    <div key={i} className="video-box" style={{ 
                        position: 'relative', 
                        background: '#0d1117', 
                        borderRadius: '8px', 
                        overflow: 'hidden',
                        aspectRatio: '16/9', /* Essential for box alignment */
                        width: '100%'
                    }}>
                        {urls[i] ? (
                            <>
                                <video ref={ref} src={urls[i]} muted playsInline style={{ 
                                    position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', 
                                    objectFit: 'fill' /* Essential for box alignment */
                                }} />
                                
                                <svg style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 10 }}>
                                    {boxes.map((b, idx) => {
                                        const [x1, y1, x2, y2] = b.box;
                                        const isAmb = b.label === 'AMBULANCE';
                                        return (
                                            <g key={idx}>
                                                <rect x={`${x1 * 100}%`} y={`${y1 * 100}%`} width={`${(x2 - x1) * 100}%`} height={`${(y2 - y1) * 100}%`} fill="none" stroke={isAmb ? '#ff3e3e' : '#00ffcc'} strokeWidth="2.5" />
                                                <text x={`${x1 * 100}%`} y={`calc(${y1 * 100}% - 6px)`} fill={isAmb ? '#ff3e3e' : '#00ffcc'} fontSize="13px" fontWeight="bold" style={{ textShadow: '1px 1px 3px rgba(0,0,0,0.8)' }}>
                                                    {b.label}
                                                </text>
                                            </g>
                                        );
                                    })}
                                </svg>
                            </>
                        ) : (
                            <div className="placeholder" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#666' }}>
                                FEED {i + 1} OFFLINE
                            </div>
                        )}
                        
                        {/* --- BOTTOM LEFT: Lane Name & Light Status --- */}
<div className="label-overlay" style={{ 
    position: 'absolute', 
    bottom: '12px', 
    left: '12px', 
    background: 'rgba(15, 20, 25, 0.9)', 
    padding: '8px 14px', 
    borderRadius: '6px', 
    zIndex: 20,
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    border: '1px solid rgba(255,255,255,0.1)'
}}>
    <span style={{ color: '#fff', fontWeight: '900', fontSize: '15px', letterSpacing: '1px' }}>
        {['NORTH', 'EAST', 'SOUTH', 'WEST'][i]}
    </span>
    <span style={{ 
        color: isActive ? '#3fb950' : '#f85149', 
        fontWeight: 'bold', 
        fontSize: '15px' 
    }}>
        {isActive ? `🟢 ${timer}s` : "🔴 WAIT"}
    </span>
</div>

{/* --- BOTTOM RIGHT: Live Units/Density --- */}
<div className="density-overlay" style={{ 
    position: 'absolute', 
    bottom: '12px', 
    right: '12px', /* <--- Pushes this specific badge to the bottom right */
    background: 'rgba(15, 20, 25, 0.9)', 
    padding: '8px 14px', 
    borderRadius: '6px', 
    zIndex: 20,
    border: '1px solid rgba(255,255,255,0.1)'
}}>
    <span style={{ color: '#fff', fontWeight: 'bold', fontSize: '14px' }}>
        Density: {simData.densities?.[i] || 0}
    </span>
</div>
                    </div>
                );
            })}
        </div>
    );
};

export default IntersectionGrid;