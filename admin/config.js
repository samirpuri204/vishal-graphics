/* Public Supabase config for the admin panel.
   The anon (publishable) key is meant to be public - it is safe in the browser
   only because every table is protected by row level security. Never put the
   service_role key in this file. */
window.VG_CONFIG = {
  url: "https://hkszxptfvqqyiebdkkvm.supabase.co",
  anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imhrc3p4cHRmdnFxeWllYmRra3ZtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE3MjY0MDksImV4cCI6MjEwNzMwMjQwOX0.C9bA6WZFEB6SeV0hY8DINo9A9YtjaY9mQYICwfqDDXk",
  mediaBucket: "media",
  inviteFunction: "invite-admin"
};
