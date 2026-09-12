UPDATE public.sending_domains
SET spf_value = 'v=spf1 include:' || COALESCE(NULLIF(spf_include, ''), 'spf.brevo.com') ||
      CASE WHEN spf_value LIKE '%-all%' THEN ' -all' ELSE ' ~all' END,
    tracking_cname = NULL
WHERE spf_value LIKE '%inboxly.email%' OR tracking_cname = 'track.inboxly.email';