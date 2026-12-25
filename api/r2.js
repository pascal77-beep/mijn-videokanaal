const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");

const s3 = new S3Client({
  region: "auto",
  endpoint: process.env.R2_ENDPOINT,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { filename, contentType } = req.body || {};

    if (
      typeof filename !== "string" ||
      !/^[a-zA-Z0-9._-]{1,150}$/.test(filename) ||
      typeof contentType !== "string" ||
      !["video/mp4", "video/webm", "video/x-matroska", "application/x-subrip", "text/plain"].includes(contentType)
    ) {
      return res.status(400).json({ error: "Ongeldige bestandsgegevens" });
    }

    const command = new PutObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME,
      Key: filename,
      ContentType: contentType,
    });

    const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 300 });

    return res.status(200).json({ uploadUrl, filename });
  } catch (error) {
    console.error("R2 upload error:", error);
    return res.status(500).json({ error: "Upload voorbereiden mislukt" });
  }
};
