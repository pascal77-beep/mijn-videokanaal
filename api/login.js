export default function handler(req, res) {
    if (req.method !== "POST") {
        return res.status(405).json({ error: "Methode niet toegestaan" });
    }

    const { username, password } = req.body;

    if (
        username === process.env.VIDEO_USERNAME &&
        password === process.env.VIDEO_PASSWORD
    ) {
        return res.status(200).json({ success: true });
    }

    return res.status(401).json({ success: false });
}
