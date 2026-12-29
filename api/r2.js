const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  DeleteObjectCommand
} = require("@aws-sdk/client-s3");

const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");

const s3 = new S3Client({
  region: "auto",
  endpoint: process.env.R2_ENDPOINT,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY
  }
});

const allowedTypes = {
  mp4: "video/mp4",
  webm: "video/webm",
  mkv: "video/x-matroska",
  srt: "application/x-subrip"
};

function getContentType(filename) {
  const extension = filename.split(".").pop().toLowerCase();
  return allowedTypes[extension] || null;
}

function geldigeBestandsnaam(filename) {
  return (
    typeof filename === "string" &&
    filename.length >= 1 &&
    filename.length <= 150 &&
    !filename.includes("/") &&
    !filename.includes("\\") &&
    filename !== "." &&
    filename !== ".." &&
    getContentType(filename) !== null
  );
}

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Method not allowed"
    });
  }

  try {
    // Controleer de Supabase-aanmelding
    const authorization = req.headers.authorization || "";
    const token = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";

    if (!token) {
      return res.status(401).json({
        error: "Niet ingelogd"
      });
    }

    const authResponse = await fetch(
      `${process.env.SUPABASE_URL}/auth/v1/user`,
      {
        headers: {
          apikey: process.env.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${token}`
        }
      }
    );

    if (!authResponse.ok) {
      return res.status(401).json({
        error: "Ongeldige login"
      });
    }

    const user = await authResponse.json();
    const prefix = `${user.id}/`;

    const {
      action = "upload",
      filename,
      contentType
    } = req.body || {};

    // VERCEL-GEBRUIKSGEGEVENS OPHALEN
    if (action === "getUsage") {
      const result = await s3.send(
        new GetObjectCommand({
          Bucket: process.env.R2_BUCKET_NAME,
          Key: "usage/vercel-usage.json"
        })
      );

      const body = await result.Body.transformToString();
      const usage = JSON.parse(body);

      return res.status(200).json({
        success: true,
        usage
      });
    }

    // VIDEO'S EN ONDERTITELS OPHALEN
    if (action === "list") {
      const result = await s3.send(
        new ListObjectsV2Command({
          Bucket: process.env.R2_BUCKET_NAME,
          Prefix: prefix,
          MaxKeys: 1000
        })
      );

      const files = await Promise.all(
        (result.Contents || []).map(async (item) => {
          const name = item.Key.slice(prefix.length);
          const type = getContentType(name);

          // Gewone link voor afspelen en ondertitels ophalen
          const playUrl = await getSignedUrl(
            s3,
            new GetObjectCommand({
              Bucket: process.env.R2_BUCKET_NAME,
              Key: item.Key
            }),
            { expiresIn: 86400 }
          );

          // Aparte downloadlink met oorspronkelijke bestandsnaam
          const safeFilename = name.replace(/["\\]/g, "_");

          const disposition =
            `attachment; filename="${safeFilename}"; ` +
            `filename*=UTF-8''${encodeURIComponent(name)}`;

          const downloadUrl = await getSignedUrl(
            s3,
            new GetObjectCommand({
              Bucket: process.env.R2_BUCKET_NAME,
              Key: item.Key,
              ResponseContentDisposition: disposition
            }),
            { expiresIn: 86400 }
          );

          return {
            filename: name,
            contentType: type || "application/octet-stream",
            size: item.Size,
            url: playUrl,
            downloadUrl
          };
        })
      );

      return res.status(200).json({ files });
    }

    // BESTAND DEFINITIEF VERWIJDEREN UIT R2
    if (action === "delete") {
      if (!geldigeBestandsnaam(filename)) {
        return res.status(400).json({
          error: "Ongeldige bestandsnaam"
        });
      }

      const key = `${prefix}${filename}`;

      await s3.send(
        new DeleteObjectCommand({
          Bucket: process.env.R2_BUCKET_NAME,
          Key: key
        })
      );

      return res.status(200).json({
        success: true,
        filename,
        message: "Bestand verwijderd uit Cloudflare R2."
      });
    }

    // UPLOADLINK AANMAKEN
    if (action === "upload") {
      if (!geldigeBestandsnaam(filename)) {
        return res.status(400).json({
          error: "Ongeldige bestandsnaam"
        });
      }

      const expectedType = getContentType(filename);

      if (contentType !== expectedType) {
        return res.status(400).json({
          error: "Bestandstype niet toegestaan"
        });
      }

      const key = `${prefix}${filename}`;

      const command = new PutObjectCommand({
        Bucket: process.env.R2_BUCKET_NAME,
        Key: key,
        ContentType: expectedType
      });

      const uploadUrl = await getSignedUrl(s3, command, {
        expiresIn: 300
      });

      return res.status(200).json({
        uploadUrl,
        filename
      });
    }

    return res.status(400).json({
      error: "Onbekende actie"
    });

  } catch (error) {
    console.error("R2 error:", error);

    return res.status(500).json({
      error: "Cloudflare R2 bewerking mislukt"
    });
  }
};
