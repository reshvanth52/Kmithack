# server.py
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import os, uuid, tempfile, math
import numpy as np
import cv2

app = Flask(__name__, static_folder=".")
CORS(app)  # allow frontend to call this backend

UPLOAD_DIR = tempfile.gettempdir()
DEFAULT_PX_PER_M = 100

def load_image_bytes(file_bytes):
    arr = np.frombuffer(file_bytes, np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    return img

def deskew_and_crop(img):
    # try detect outer rect and warp; safe fallback returns original
    try:
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        bl = cv2.GaussianBlur(gray, (5,5), 0)
        th = cv2.adaptiveThreshold(bl, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY, 15, 12)
        contours, _ = cv2.findContours(th, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not contours:
            return img
        cnt = max(contours, key=cv2.contourArea)
        peri = cv2.arcLength(cnt, True)
        approx = cv2.approxPolyDP(cnt, 0.02 * peri, True)
        if len(approx) == 4:
            pts = approx.reshape(4,2).astype('float32')
            s = pts.sum(axis=1); diff = np.diff(pts, axis=1)
            tl = pts[np.argmin(s)]; br = pts[np.argmax(s)]
            tr = pts[np.argmin(diff)]; bl = pts[np.argmax(diff)]
            src = np.array([tl, tr, br, bl], dtype='float32')
            widthA = np.linalg.norm(br - bl); widthB = np.linalg.norm(tr - tl)
            maxW = int(max(widthA, widthB))
            heightA = np.linalg.norm(tr - br); heightB = np.linalg.norm(tl - bl)
            maxH = int(max(heightA, heightB))
            dst = np.array([[0,0],[maxW-1,0],[maxW-1,maxH-1],[0,maxH-1]], dtype='float32')
            M = cv2.getPerspectiveTransform(src, dst)
            warped = cv2.warpPerspective(img, M, (maxW, maxH))
            return warped
    except Exception as e:
        print("deskew error:", e)
    return img

def merge_lines_simple(lines, dist_threshold=20, angle_threshold_deg=10):
    if not lines:
        return []
    used = [False]*len(lines)
    merged = []
    def angle(line):
        x1,y1,x2,y2=line
        return math.degrees(math.atan2(y2-y1, x2-x1))
    for i,l1 in enumerate(lines):
        if used[i]: continue
        x1,y1,x2,y2 = l1
        pts = [np.array([x1,y1]), np.array([x2,y2])]
        used[i] = True
        a1 = angle(l1)
        for j,l2 in enumerate(lines[i+1:], start=i+1):
            if used[j]: continue
            a2 = angle(l2)
            if abs(((a1 - a2)+180)%180) < angle_threshold_deg:
                x3,y3,x4,y4 = l2
                if min(np.linalg.norm(pts[0]-[x3,y3]), np.linalg.norm(pts[0]-[x4,y4]),
                       np.linalg.norm(pts[1]-[x3,y3]), np.linalg.norm(pts[1]-[x4,y4])) < dist_threshold:
                    pts.append(np.array([x3,y3])); pts.append(np.array([x4,y4])); used[j]=True
        maxd = -1; pair=(pts[0], pts[0])
        for p in pts:
            for q in pts:
                d = np.linalg.norm(p-q)
                if d > maxd:
                    maxd = d; pair=(p,q)
        p,q = pair
        merged.append((int(p[0]), int(p[1]), int(q[0]), int(q[1])))
    return merged

def extract_walls_rooms(img, px_per_m=None):
    h,w = img.shape[:2]
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    edges = cv2.Canny(gray,50,150,apertureSize=3)
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT,(3,3))
    dil = cv2.dilate(edges, kernel, iterations=2)
    lines = cv2.HoughLinesP(dil, 1, np.pi/180, threshold=60, minLineLength=40, maxLineGap=20)
    raw=[]
    if lines is not None:
        for l in lines:
            raw.append(tuple(map(int,l[0])))
    merged = merge_lines_simple(raw)
    if px_per_m is None:
        px_per_m = DEFAULT_PX_PER_M
    # simple room detection (bounding boxes of large contours)
    _, th = cv2.threshold(gray, 200,255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    kernel2 = cv2.getStructuringElement(cv2.MORPH_RECT,(9,9))
    closed = cv2.morphologyEx(th, cv2.MORPH_CLOSE, kernel2, iterations=2)
    contours, _ = cv2.findContours(closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    rooms=[]
    for cnt in contours:
        area = cv2.contourArea(cnt)
        if area < 1500: continue
        x,y,ww,hh = cv2.boundingRect(cnt)
        rooms.append({"x":int(x),"y":int(y),"w":int(ww),"h":int(hh),"area_px":int(area)})
    return {"walls_px": merged, "rooms_px": rooms, "px_per_m": px_per_m}

def detect_openings_by_template(img, wall_lines, px_per_m):
    # keep simple for demo: return empty list (frontend handles empty openings)
    return []

@app.route("/extract", methods=["POST"])
def extract():
    f = request.files.get("file")
    if not f:
        return jsonify({"error":"no file uploaded"}), 400
    fname = os.path.join(UPLOAD_DIR, f"{uuid.uuid4().hex}_{f.filename}")
    f.save(fname)
    with open(fname,"rb") as fh:
        img_bytes = fh.read()
    try:
        img = load_image_bytes(img_bytes)
    except Exception as e:
        return jsonify({"error":"could not read image","detail":str(e)}), 400
    img_proc = deskew_and_crop(img)
    data = extract_walls_rooms(img_proc)
    wall_lines = data["walls_px"]
    rooms_px = data["rooms_px"]
    px_per_m = data["px_per_m"]
    openings = detect_openings_by_template(img_proc, wall_lines, px_per_m)
    walls_m=[]
    for (x1,y1,x2,y2) in wall_lines:
        walls_m.append({"from":[round(x1/px_per_m,3), round(y1/px_per_m,3)], "to":[round(x2/px_per_m,3), round(y2/px_per_m,3)]})
    rooms_m=[]
    for r in rooms_px:
        rooms_m.append({"position":[round(r["x"]/px_per_m,3), round(r["y"]/px_per_m,3)], "width":round(r["w"]/px_per_m,3), "depth":round(r["h"]/px_per_m,3)})
    result = {"walls":walls_m, "rooms":rooms_m, "openings":openings, "px_per_m":px_per_m}
    try:
        os.remove(fname)
    except:
        pass
    return jsonify(result)

@app.route("/", methods=["GET"])
def root_index():
    return send_from_directory(".", "index.html")

if __name__ == "__main__":
    # fixed port 5000
    app.run(host="127.0.0.1", port=5000, debug=True)
