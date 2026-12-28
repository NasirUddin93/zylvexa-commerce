-- CreateTable
CREATE TABLE "backup_runs" (
    "finished_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "file_name" VARCHAR(200) NOT NULL,
    "size_bytes" BIGINT NOT NULL,

    CONSTRAINT "backup_runs_pkey" PRIMARY KEY ("finished_at")
);
