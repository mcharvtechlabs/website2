/**
 * OAuth Configuration for Google & LinkedIn Login
 * Used for Review System Authentication
 */

import passport from 'passport';
import GoogleStrategy from 'passport-google-oauth20';
import LinkedInStrategy from 'passport-linkedin-oauth2';
import dotenv from 'dotenv';

dotenv.config();

// Configure Google OAuth - only if credentials are provided
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  passport.use(
    new GoogleStrategy.Strategy(
      {
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL: process.env.GOOGLE_CALLBACK_URL || (process.env.NODE_ENV === 'production'
          ? 'https://mcharvtechlabs.com/auth/google/callback'
          : 'http://localhost:3000/auth/google/callback')
      },
      (accessToken, refreshToken, profile, done) => {
        const user = {
          id: profile.id,
          provider: 'google',
          name: profile.displayName,
          email: profile.emails?.[0]?.value || '',
          picture: profile.photos?.[0]?.value || '',
          raw: profile
        };
        return done(null, user);
      }
    )
  );
}

// Configure LinkedIn OAuth - only if credentials are provided
if (process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET) {
  passport.use(
    new LinkedInStrategy.Strategy(
      {
        clientID: process.env.LINKEDIN_CLIENT_ID,
        clientSecret: process.env.LINKEDIN_CLIENT_SECRET,
        callbackURL: process.env.LINKEDIN_CALLBACK_URL || 'http://localhost:3000/auth/linkedin/callback',
        scope: ['r_emailaddress', 'r_liteprofile']
      },
      (accessToken, refreshToken, profile, done) => {
        const user = {
          id: profile.id,
          provider: 'linkedin',
          name: profile.displayName,
          email: profile.emails?.[0]?.value || '',
          picture: profile.photos?.[0]?.value || '',
          raw: profile
        };
        return done(null, user);
      }
    )
  );
}

// Serialize user for session
passport.serializeUser((user, done) => {
  done(null, user);
});

// Deserialize user from session
passport.deserializeUser((user, done) => {
  done(null, user);
});

export default passport;
