update deliveries set status='unknown',reason='Interrupted submission; reconcile with provider' where status='submitting';
