# GradeWise — Java 21 + Spring Boot + Vaadin + PostgreSQL Deployment Bundle

This directory contains the deployment-ready **Java 21 + Spring Boot + Vaadin + PostgreSQL + Flyway** edition of GradeWise, including Maven Wrapper (`mvnw` and `mvnw.cmd`) so you do **not** need Maven pre-installed on Windows, macOS, or Linux.

## Prerequisites on Windows
1. Install **Java 21 (JDK 21)** from [Adoptium Temurin](https://adoptium.net/) and verify `java -version` shows `21`.
2. Install **PostgreSQL 16** (or use Docker Desktop with `docker compose up`).

## Running on Windows Without Installing Maven
Open PowerShell or Command Prompt inside `java-spring-boot`:

```cmd
set SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5432/gradewise
set SPRING_DATASOURCE_USERNAME=gradewise
set SPRING_DATASOURCE_PASSWORD=your_postgres_password
mvnw.cmd spring-boot:run
```

Run JUnit 5 tests on Windows:
```cmd
mvnw.cmd test
```

## Running with Docker & PostgreSQL (Recommended)
```bash
docker compose up --build
```
Then open `http://localhost:8080`.

## Environment Variables
| Variable | Purpose | Default |
|---|---|---|
| `SPRING_DATASOURCE_URL` | PostgreSQL JDBC URL | `jdbc:postgresql://localhost:5432/gradewise` |
| `SPRING_DATASOURCE_USERNAME` | PostgreSQL username | `gradewise` |
| `SPRING_DATASOURCE_PASSWORD` | PostgreSQL password | *(required)* |
| `PORT` | HTTP server port | `8080` |
| `GRADEWISE_ADMIN_PASSCODE` | Optional admin syllabus passcode | *(unset)* |

## Deploying to a Java-Compatible Hosting Provider
Because static/Node sandboxes cannot compile Java/Vaadin directly, deploy this bundle to any Docker/JVM cloud host:
1. **Render / Railway / Fly.io**: Connect your Git repository pointing to `/java-spring-boot/Dockerfile`, provision a managed PostgreSQL database, and set `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, and `SPRING_DATASOURCE_PASSWORD`.
2. **HTTPS**: Managed hosts (Render, Railway, Fly.io) automatically provision TLS/HTTPS certificates on your public URL.
