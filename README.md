# AI-Powered Workplace Safety & PPE Monitoring System

An end-to-end, event-driven microservices platform that detects workers via IP security cameras, verifies hard-hat (PPE) compliance in real time, dispatches live violation alerts to operators, and supports remote camera management.

> **Note:** Developed in collaboration with **8K Güvenlik & Bilişim** (07/2026 – 11/2026).

---

## System Architecture & Microservices

The platform consists of 5 containerized services orchestrated via **Docker Compose** with multi-stage Dockerfiles and dependency ordering:

| Microservice | Tech Stack | Core Responsibility |
| :--- | :--- | :--- |
| **`yolo-api`** | Python 3.10, FastAPI, OpenCV, YOLOv8, NumPy, pika | Runs dual-model inference (custom-trained `best.pt` for helmets + `yolov8n` for workers), applies area and bounding-box spatial validation, and publishes violation events asynchronously. |
| **`rabbitmq`** | RabbitMQ 3 (Management) | Decouples AI inference from backend processing via the `ihlal_kuyrugu` message queue for reliable, non-blocking event delivery. |
| **`backend-api`** | C#, ASP.NET Core, SignalR, Entity Framework Core | Consumes queue messages via `BackgroundService`, enforces thread-safe cooldown throttling to prevent alert flooding, persists records, and broadcasts live WebSocket notifications. |
| **`db`** | PostgreSQL 15 | Relationally stores UTC-timestamped camera violation logs and system data. |
| **`frontend-react`** | React, TypeScript, Vite, TensorFlow.js, Nginx | Real-time operator dashboard featuring live video playback, instant SignalR violation alerts, and remote camera controls (storage cleanup & remote reset). |

---

## Key Engineering Highlights

* **Dual-Model Spatial Validation:** Combines a custom-trained helmet detector (`best.pt`) with a person detector (`yolov8n`), filtering out distant false positives (>1% frame area threshold) and matching helmet center coordinates against worker bounding boxes.
* **Resilient Event Processing:** Implements a **thread-safe 10-second cooldown** mechanism using `ConcurrentDictionary` inside the .NET consumer service to prevent duplicate alert spam from consecutive video frames.
* **Containerized Deployment:** Packaged with multi-stage Dockerfiles (Node/Nginx for frontend, slim Python for AI inference) so the entire polyglot stack spins up with a single command.

---

## Getting Started

Make sure **Docker** and **Docker Compose** are installed on your machine.

```bash
# Clone the repository
git clone [https://github.com/MehmetKeremSaman/ai-ppe-safety-monitor.git](https://github.com/MehmetKeremSaman/ai-ppe-safety-monitor.git)
cd ai-ppe-safety-monitor

# Build and start all microservices
docker compose up --build -d
```

---

## Contact

**Mehmet Kerem Saman** — Computer Engineering Student  
* **GitHub:** [github.com/MehmetKeremSaman](https://github.com/MehmetKeremSaman)
* **LinkedIn:** [linkedin.com/in/mehmet-kerem-saman-abob043b7](https://linkedin.com/in/mehmet-kerem-saman-abob043b7)
