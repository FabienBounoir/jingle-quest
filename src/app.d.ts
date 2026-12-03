declare global {
	namespace App {
		interface Locals {
			user: { id: string; email: string; displayName: string } | null;
			isAdmin: boolean;
			/** Connecté par le lien télé d'un admin : écran géant seulement. */
			screen: boolean;
			sessionToken: string | null;
		}
	}
}

export {};
