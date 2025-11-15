# PlanAI — How to Run

This project contains:
1. Backend (Flask, Python)
2. Frontend (HTML + JavaScript)

Follow these steps to run everything locally.

------------------------------------------------------------
1. Install Python Dependencies
------------------------------------------------------------

Open a terminal inside the project folder and run:

python -m venv venv
venv\Scripts\activate      (Windows)

Then install required libraries:

pip install flask flask-cors opencv-python numpy

------------------------------------------------------------
2. Start the Backend
------------------------------------------------------------

Run:

python server.py

If successful, Flask will show:

Running on http://127.0.0.1:8000

Keep this terminal open.

------------------------------------------------------------
3. Start the Frontend
------------------------------------------------------------

You MUST run a local server. Do NOT double-click index.html.

Option A — VS Code Live Server (recommended):
Right-click index.html → "Open with Live Server"
This opens:
http://127.0.0.1:5500

Option B — Python Built-In Server:
python -m http.server 5500

Then open in browser:
http://127.0.0.1:5500/index.html

------------------------------------------------------------
4. Using the Application
------------------------------------------------------------

• Open the frontend (port 5500)
• Make sure the backend (port 8000) is running
• Upload any 2D floorplan blueprint image
• The backend extracts walls/rooms and returns JSON
• Frontend renders the 3D floorplan using Three.js

------------------------------------------------------------
Folder Structure
------------------------------------------------------------

project/
  server.py
  index.html
  app.js
  floorplan.json (optional)
  venv/ (ignored)

------------------------------------------------------------
Done!
------------------------------------------------------------

Backend runs on: http://127.0.0.1:8000
Frontend runs on: http://127.0.0.1:5500
