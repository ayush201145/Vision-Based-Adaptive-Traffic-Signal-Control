import sys
import json
import time
import os
import cv2
import glob
import pickle
import warnings
import datetime
from ultralytics import YOLO

# Suppress scikit-learn warnings if versions differ
warnings.filterwarnings("ignore", category=UserWarning)

# --- SIGNAL STATE MACHINE (SSM) PARAMETERS ---
# Derived from SSM mathematical framework
C_i = 25.0              # Lane capacity (max vehicles in ROI)
G_min = 10.0            # G1: Minimum green time
G_max_peak = 55.0       # G3: Peak-Hour Saturation cap
BETA = 50.0             # Density-to-time scaling coefficient
ALPHA = 0.4             # G2: Predictive blending coefficient 
R_min = 8.0             # R1: Standard Red Hold
FAIRNESS_TIMER = 90.0   # R2: Opposing Saturation Hold
K_THRESHOLD = 3         # EMV confirmation frame count threshold
MAX_HOURLY_VOL = 6000.0 # Normalization cap for predictor.pkl output

CONF_LEVEL = 0.35

def get_latest_video(video_dir, lane_id):
    files = glob.glob(os.path.join(video_dir, f"{lane_id}_*.mp4"))
    if not files:
        fallback = os.path.join(video_dir, f"{lane_id}.mp4")
        return fallback if os.path.exists(fallback) else None
    return max(files, key=os.path.getmtime)

def calculate_ssm_green_time(N_i, predicted_rho_i, has_emv):
    """
    Computes green time using Predictive-Blended and Saturation Cap formulas.
   
    """
    rho_i = min(1.0, N_i / C_i) 

    # E1 & E2: Emergency Vehicle Priority Overrides
    if has_emv:
        return 55.0 if rho_i >= 0.5 else 30.0
    
    # Blending the real-time YOLO density with your ML Predictor's output
    blended_rho = (ALPHA * rho_i) + ((1.0 - ALPHA) * predicted_rho_i)
    
    # Saturation Cap Formula
    G_i = G_min + (BETA * blended_rho)
    return min(G_i, G_max_peak)

def main():
    base_dir = os.path.dirname(os.path.abspath(__file__))
    
    # --- LOAD MODELS ---
    traffic_model = YOLO('yolov8n.pt') 
    amb_model = YOLO(os.path.join(base_dir, 'weights', 'best.pt'))
    
    # Load the Custom Predictor
    predictor_path = os.path.join(base_dir, 'weights', 'predictor.pkl')
    ml_predictor = None
    try:
        with open(predictor_path, 'rb') as f:
            ml_predictor = pickle.load(f)
            print(f"PY-LOG: Successfully loaded predictor.pkl", file=sys.stderr)
    except Exception as e:
        print(f"PY-LOG: WARNING - Could not load predictor.pkl: {e}. Falling back to EWMA.", file=sys.stderr)

    video_dir = os.path.normpath(os.path.join(base_dir, "../backend/uploads/"))
    lane_map = {"lane1": 0, "lane2": 1, "lane3": 2, "lane4": 3}
    caps = {}
    current_files = {l: None for l in lane_map.keys()}
    
    current_active_lane = 0
    last_switch_time = time.time()
    start_time = time.time()
    last_record_time = 0
    finished_lanes = [False] * 4
    
    total_vehicles = [0] * 4
    emergency_counts = [0] * 4
    class_matrix = {"car": [0]*4, "motorcycle": [0]*4, "bus": [0]*4, "truck": [0]*4}
    emv_buffer = [0] * 4 
    predicted_rho = [0.0, 0.0, 0.0, 0.0]

    while True:
        if all(finished_lanes):
            green_times = [int(calculate_ssm_green_time(total_vehicles[i], predicted_rho[i], emergency_counts[i] > 0)) for i in range(4)]
            print(json.dumps({
                "status": "SIMULATION_COMPLETE",
                "final_stats": {
                    "total_vehicles": total_vehicles,
                    "emergencies": emergency_counts,
                    "class_matrix": class_matrix,
                    "green_times": green_times
                }
            }), flush=True)
            break

        densities = [0] * 4
        lane_boxes = [[], [], [], []]

        for lane_id, idx in lane_map.items():
            if finished_lanes[idx]: continue
            video_path = get_latest_video(video_dir, lane_id)
            if not video_path: continue

            if video_path != current_files[lane_id]:
                caps[lane_id] = cv2.VideoCapture(video_path)
                current_files[lane_id] = video_path

            ret, frame = caps[lane_id].read()
            if not ret:
                finished_lanes[idx] = True
                continue

            t_res = traffic_model(frame, verbose=False, conf=CONF_LEVEL, classes=[2,3,5,7])[0]
            densities[idx] = len(t_res.boxes)
            
            for b in t_res.boxes:
                cls_name = traffic_model.names[int(b.cls)]
                if cls_name in class_matrix:
                    class_matrix[cls_name][idx] += 1
                    total_vehicles[idx] += 1
                lane_boxes[idx].append({"box": b.xyxyn[0].tolist(), "label": cls_name.upper()})

            a_res = amb_model(frame, verbose=False, conf=0.60)[0] # tau_emv = 0.60
            if len(a_res.boxes) > 0:
                emv_buffer[idx] += 1
                lane_boxes[idx].append({"box": a_res.boxes.xyxyn[0].tolist(), "label": "AMBULANCE"})
            else:
                emv_buffer[idx] = max(0, emv_buffer[idx] - 1)
                
            if emv_buffer[idx] >= K_THRESHOLD: # K=3 threshold
                emergency_counts[idx] += 1

        # --- ML PREDICTOR UPDATE (1 Hz) ---
        now = time.time()
        elapsed = int(now - start_time)
        if elapsed > last_record_time:
            # Extract live system time for the predictor
            current_dt = datetime.datetime.now()
            day_of_week = current_dt.weekday() # Monday = 0
            hour_of_day = current_dt.hour
            
            if ml_predictor:
                try:
                    # Feed Day_of_Week and Hour_of_Day matching dataset structure
                    features = [[day_of_week, hour_of_day]] 
                    raw_prediction = ml_predictor.predict(features)[0]
                    
                    # Normalize raw volume output into a 0.0 - 1.0 rho ratio
                    normalized_pred_rho = max(0.0, min(1.0, float(raw_prediction) / MAX_HOURLY_VOL))
                    
                    for i in range(4):
                        predicted_rho[i] = normalized_pred_rho
                except Exception as e:
                    print(f"PY-LOG: Predictor Error - {e}", file=sys.stderr)
                    # Fallback to EWMA on error
                    for i in range(4):
                        current_rho = min(1.0, densities[i] / C_i)
                        predicted_rho[i] = (ALPHA * current_rho) + ((1.0 - ALPHA) * predicted_rho[i])
            else:
                for i in range(4):
                    current_rho = min(1.0, densities[i] / C_i)
                    predicted_rho[i] = (ALPHA * current_rho) + ((1.0 - ALPHA) * predicted_rho[i])
            
            last_record_time = elapsed

        # --- SIGNAL STATE MACHINE (SSM) EXECUTION ---
        time_diff = now - last_switch_time
        active_emvs = [i for i, b in enumerate(emv_buffer) if b >= K_THRESHOLD]
        
        current_G_max = calculate_ssm_green_time(densities[current_active_lane], predicted_rho[current_active_lane], current_active_lane in active_emvs)
        
        target_lane = current_active_lane
        
        if active_emvs:
            target_lane = max(active_emvs, key=lambda i: densities[i]) 
        elif sum(densities) > 0:
            target_lane = densities.index(max(densities)) 

        force_switch = False
        if target_lane != current_active_lane:
            if active_emvs:
                force_switch = True 
            elif time_diff >= current_G_max:
                force_switch = True 
            elif time_diff >= FAIRNESS_TIMER:
                force_switch = True 

        if force_switch and time_diff >= R_min:
            current_active_lane = target_lane
            last_switch_time = now
            time_diff = 0.0
            current_G_max = calculate_ssm_green_time(densities[current_active_lane], predicted_rho[current_active_lane], current_active_lane in active_emvs)

        print(json.dumps({
            "status": "EMERGENCY_OVERRIDE" if active_emvs else "NORMAL_CYCLE",
            "active_lane": current_active_lane,
            "timer": int(max(0, current_G_max - time_diff)),
            "densities": densities,
            "lane_boxes": lane_boxes
        }), flush=True)
        
        time.sleep(0.05)

if __name__ == '__main__':
    main()