export const page_styles = `<style>
    /* ------------------------------------------------------------------
       1. Global Scheme Config & Custom Variables
       ------------------------------------------------------------------ */
    :root {
      /* Declaring support for both schemes enables light-dark() to function */
      color-scheme: light dark;

      /* Page backgrounds & main text colors */
      --body-bg: light-dark(#f1f5f9, #0f172a);
      --text-main: light-dark(#1e293b, #e2e8f0);
      
      /* Card wrapper elements */
      --card-bg: light-dark(#ffffff, #1e293b);
      --card-border: light-dark(#e2e8f0, #334155);
      
      /* Header & Footer elements */
      --header-bg: light-dark(#f8fafc, #0f172a);
      --text-muted: light-dark(#64748b, #94a3b8);
      
      /* Agent Bubbles */
      --agent-bg: light-dark(#f1f5f9, #334155);
      --agent-border: light-dark(#e2e8f0, #475569);
      
      /* Inputs */
      --input-bg: light-dark(#ffffff, #1e293b);
      --input-border: light-dark(#cbd5e1, #475569);
      --input-placeholder: light-dark(#94a3b8, #64748b);
      --input-focus-shadow: light-dark(rgba(59, 130, 246, 0.15), rgba(59, 130, 246, 0.3));

      /* Scrollbar */
      --scrollbar-track: light-dark(#f1f5f9, #0f172a);
      --scrollbar-thumb: light-dark(#cbd5e1, #334155);
    }

    /* ------------------------------------------------------------------
       2. Base Styling & Reset
       ------------------------------------------------------------------ */
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    html {
      scroll-behavior: smooth;
    }

    /* Custom Scrollbar for the Entire Page */
    html::-webkit-scrollbar {
      width: 10px;
    }

    html::-webkit-scrollbar-track {
      background: var(--scrollbar-track);
    }

    html::-webkit-scrollbar-thumb {
      background-color: var(--scrollbar-thumb);
      border-radius: 10px;
      border: 2px solid var(--scrollbar-track);
    }

    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background-color: var(--body-bg);
      color: var(--text-main);
      display: flex;
      justify-content: center;
      align-items: flex-start;
      min-height: 100vh;
      padding: 40px 20px;
      transition: background-color 0.3s ease, color 0.3s ease;
    }
</style>`;

export const app_styles = `<style>
   /* Main Layout - Styled directly as the central card now */
    .layout {
      width: 100%;
      max-width: 600px;
      background-color: var(--card-bg);
      border-radius: 16px;
      box-shadow: 0 10px 25px -5px rgba(15, 23, 42, 0.08), 0 8px 10px -6px rgba(15, 23, 42, 0.08);
      border: 1px solid var(--card-border);
      display: flex;
      flex-direction: column;
      overflow: hidden; /* Clips children to the border-radius */
      transition: background-color 0.3s ease, border-color 0.3s ease;
    }

    /* Chat Messages Container */
    .chat {
      padding: 24px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    /* Message Bubbles Base Style */
    .message {
      max-width: 75%;
      padding: 12px 16px;
      border-radius: 18px;
      font-size: 15px;
      line-height: 1.5;
      word-wrap: break-word;
      animation: fadeInUp 0.25s ease-out forwards;
    }

    /* User Message Styling (Sent) */
    .message-user {
      align-self: flex-end;
      background-color: #3b82f6; /* Classic Accent Blue */
      color: #ffffff;
      border-bottom-right-radius: 4px; /* Distinct message tail */
    }

    /* Agent/AI Message Styling (Received) */
    .message-agent {
      align-self: flex-start;
      background-color: var(--agent-bg);
      color: var(--text-main);
      border-top-left-radius: 4px; /* Distinct message tail */
      border: 1px solid var(--agent-border);
      transition: background-color 0.3s ease, border-color 0.3s ease, color 0.3s ease;
    }

    /* ------------------------------------------------------------------
       4. PROMPT & FORM CSS RULES (Using Variables)
       ------------------------------------------------------------------ */
    
    .prompt {
      padding: 16px 20px;
      background-color: var(--header-bg);
      border-top: 1px solid var(--card-border);
      transition: background-color 0.3s ease, border-color 0.3s ease;
    }

    .prompt form {
      display: flex;
      gap: 12px;
      align-items: flex-end;
    }

    .prompt textarea {
      flex-grow: 1;
      background-color: var(--input-bg);
      border: 1px solid var(--input-border);
      border-radius: 12px;
      padding: 12px 16px;
      color: var(--text-main);
      font-size: 15px;
      font-family: inherit;
      resize: none;
      height: 48px;
      max-height: 120px;
      outline: none;
      transition: border-color 0.2s, box-shadow 0.2s, background-color 0.3s ease, color 0.3s ease;
    }

    .prompt textarea::placeholder {
      color: var(--input-placeholder);
    }

    /* Interactive states on focus */
    .prompt textarea:focus {
      border-color: #3b82f6;
      box-shadow: 0 0 0 3px var(--input-focus-shadow);
    }

    /* Submit Button styling */
    .prompt button[type="submit"] {
      background-color: #3b82f6;
      color: #ffffff;
      border: none;
      border-radius: 10px;
      padding: 0 20px;
      height: 48px;
      font-size: 15px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: background-color 0.15s, transform 0.1s;
    }

    .prompt button[type="submit"]:hover {
      background-color: #2563eb;
    }

    .prompt button[type="submit"]:active {
      transform: scale(0.97);
    }

    /* Entry Animations */
    @keyframes fadeInUp {
      from {
        opacity: 0;
        transform: translateY(12px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
</style>`;
