

import { closeClient, commit, getClient, query, rollback, transactionQuery } from './dbService';
import { userQueries } from '../sql/user.queries';
import { adminQueries } from '../sql/admin.queries';
import { UpdateUsernameError, validateUsername } from './auth.service';

export type AdminUser = {
    user_id: number;
    username: string;
    email: string;
    admin: boolean;
    username_change_locked: boolean;
    banned: boolean;
};

export type AdminUserUpdate = {
    username: string;
    usernameChangeLocked: boolean;
    banned: boolean;
};

// src/services/admin.service.ts
// Admin Service
// This service handles any admin-specific operations
export class AdminService {

    /**
     * Verify if a user is an admin
     * @param userId The ID of the user to verify
     * @returns A promise that resolves to true if the user is an admin, false otherwise
     */
    async verifyAdminUser(userId: string): Promise<boolean> {
        try {
            const result = await query(userQueries.isAdminUser, [userId]);
            return result.rows[0]?.admin || false;
        } catch (error) {
            throw new Error(`Failed to verify admin user: ${error}`);
        }
    }

    /**
     * Search users by username.
     * @param name The username search text.
     * @returns Matching users with user_id, username, and admin status.
     */
    async searchUsersByName(name: string) {
        try {
            const searchValue = `%${String(name ?? '').trim()}%`;
            const result = await query(adminQueries.searchUsersByName, [searchValue]);
            return result.rows;
        } catch (error) {
            throw new Error(`Failed to search users: ${error}`);
        }
    }

    async getUserForEdit(userId: number): Promise<AdminUser | null> {
        const result = await query(adminQueries.getUserForEdit, [userId]);
        return result.rows[0] ?? null;
    }

    async updateUser(userId: number, update: AdminUserUpdate): Promise<AdminUser> {
        const username = update.username.trim();
        if (!username || username.length > 30) {
            throw new UpdateUsernameError('Username must be between 1 and 30 characters');
        }
        validateUsername(username);

        const client = await getClient();
        try {
            await transactionQuery(client, 'BEGIN');
            const current = await transactionQuery(client, adminQueries.getUserForEdit, [userId]);
            const currentUser = current.rows[0] as AdminUser | undefined;
            if (!currentUser) {
                throw new Error('User not found');
            }

            const duplicate = await transactionQuery(
                client,
                'SELECT public_user_id FROM swimswam_user WHERE LOWER(username) = LOWER($1) AND public_user_id <> $2',
                [username, userId],
            );
            if (duplicate.rows.length > 0) {
                throw new UpdateUsernameError('Username is already taken');
            }

            if (update.banned || currentUser.banned) {
                await transactionQuery(client, adminQueries.deleteUserSessions, [currentUser.username]);
            }

            const result = await transactionQuery(client, adminQueries.updateUser, [
                userId,
                username,
                update.usernameChangeLocked,
                update.banned,
            ]);
            await commit(client);
            return result.rows[0] as AdminUser;
        } catch (error) {
            await rollback(client);
            throw error;
        } finally {
            await closeClient(client);
        }
    }
  
}

export default new AdminService();