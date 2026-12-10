# Stage 1: Build React + Vite + TypeScript frontend
FROM node:22-alpine AS frontend-builder
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Python + Flask + Gunicorn runtime (Hugging Face Spaces UID 1000, port 7860)
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=7860 \
    CACHE_TTL_SECONDS=1800 \
    REFRESH_COOLDOWN_SECONDS=35 \
    LIQUIPEDIA_USER_AGENT="AICTierListTool/1.0 (HuggingFace Space; https://huggingface.co/spaces)"

RUN useradd -m -u 1000 user

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ ./backend/
COPY --from=frontend-builder /frontend/dist ./frontend/dist

RUN mkdir -p /app/data/cache /app/data/icons && chown -R user:user /app

USER user
EXPOSE 7860

CMD ["sh", "-c", "gunicorn -w 1 --threads 4 --timeout 60 -b 0.0.0.0:${PORT:-7860} 'backend.app:create_app()'"]
