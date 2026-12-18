import { TPlatform, ISendPostData, IReplyTo } from '../../types/web3-posting';
import { fetchWAuth } from '../auth';
import type { IMainStore } from '../../types/store';
import type { Ref } from 'vue';
import { LOCAL_POSTING_PLATFORMS, restoreLocalPostingConnections, submitBlueskyPost } from './bsky';
import { submitBufferPost, submitBufferThread } from './buffer';
import { postLocalThreads } from './local-threads';
import { postLocalFarcaster } from './local-farcaster';
import { postLocalMastodon } from './local-mastodon';

export const API_BASE = import.meta.env.VITE_YUP_API_BASE;

export const PLATFORMS: TPlatform[] = ["x", "threads", "bsky", "mastodon", "farcaster", "lens"];

export const mediaUpload = async (
    _store: IMainStore,
    platforms: TPlatform[],
    file: File
): Promise<Partial<Record<TPlatform, File>>> => {
    if (!platforms.length) throw new Error('Select at least one platform before adding media.')
    if (!platforms.every((platform) => LOCAL_POSTING_PLATFORMS.includes(platform))) {
        throw new Error('One or more selected platforms do not support local media uploads.')
    }

    const media: Partial<Record<TPlatform, File>> = {}
    LOCAL_POSTING_PLATFORMS.forEach((platform) => {
        media[platform] = file
    })
    return media
}

export const submitPost = async ({
    store,
    sendData
}: {
        store: IMainStore
    sendData: ISendPostData
}
) => {
    const platforms = sendData.platforms ?? []
    if (!platforms.length) return { error: true, message: 'Select at least one platform to post.' }
    if (!platforms.every((platform) => LOCAL_POSTING_PLATFORMS.includes(platform))) {
        return { error: true, message: 'One or more selected platforms are not supported for local posting.' }
    }

    const status: Record<string, { ok: boolean; message?: string; id?: string; uri?: string }> = {}
    const results = await Promise.all(platforms.map(async (platform) => {
            try {
                if (platform === 'bsky') {
                    const post = await submitBlueskyPost({
                        content: sendData.content,
                        media: sendData.media
                    })
                    status[platform] = { ok: true, uri: post.uri }
                } else if (platform === 'lens') {
                    const { submitLensPost } = await import('./lens')
                    const post = await submitLensPost({
                        content: sendData.content,
                        media: sendData.media,
                        replyTo: sendData.replyTo?.lens
                    })
                    status[platform] = { ok: true, id: post.id ?? post.hash }
                } else if (platform === 'x') {
                    if (sendData.replyTo?.x) {
                        throw new Error('Buffer X reply posting is not supported yet.')
                    }
                    const post = await submitBufferPost({
                        content: sendData.content,
                        media: sendData.media.map((media) => ({
                            x: media.x ?? media.bsky ?? media.lens
                        }))
                    })
                    status[platform] = { ok: true, id: post.id }
                } else if (platform === 'threads') {
                    const post = await postLocalThreads(sendData.content, sendData.media)
                    status[platform] = { ok: true, id: post.id, ...('warning' in post && typeof post.warning === 'string' ? { message: post.warning } : {}) }
                } else if (platform === 'farcaster') {
                    const post = await postLocalFarcaster(sendData.content, sendData.media)
                    status[platform] = { ok: true, id: post.hash }
                } else if (platform === 'mastodon') {
                    const post = await postLocalMastodon(sendData.content, sendData.media)
                    status[platform] = { ok: true, id: post.id }
                }
                return { platform, ok: true }
            } catch (error) {
                try {
                    await restoreLocalPostingConnections(store)
                } catch (restoreError) {
                    console.error('Could not restore connections after posting:', restoreError)
                }
                const message = error instanceof Error ? error.message : 'Posting failed.'
                status[platform] = { ok: false, message }
                return { platform, ok: false, message }
            }
        }))
    const failures = results.filter((result) => !result.ok)
    if (!failures.length) return { status }
    const successes = results.length - failures.length
    const message = failures.map((failure) => `${failure.platform}: ${failure.message}`).join('; ')
    if (!successes) return { error: true, message, status }
    return {
        error: true,
        partial: true,
        local: true,
        platforms: failures.map((failure) => failure.platform),
        message,
        status
    }
}

export const submitThread = async ({
    store,
    sendData
}: {
        store: IMainStore
    sendData: {
        posts: ISendPostData[]
        platforms: TPlatform[]
        replyTo?: IReplyTo
    }
}
) => {
    if (!sendData.platforms.length) return { error: true, message: 'Select at least one platform to post.' }
    if (!sendData.platforms.every((platform) => LOCAL_POSTING_PLATFORMS.includes(platform))) {
        return { error: true, message: 'One or more selected platforms are not supported for local posting.' }
    }
    if (sendData.platforms.includes('threads') || sendData.platforms.includes('farcaster') || sendData.platforms.includes('mastodon')) {
        return { error: true, message: 'Multi-post threads are not supported for Threads, Farcaster, or Mastodon yet. Publish individual posts instead.' }
    }

    const status: Record<string, { ok: boolean; postedCount?: number; message?: string }> = {}
    await Promise.all(sendData.platforms.map(async (platform) => {
            let postedCount = 0
            let blueskyRoot: { uri: string; cid: string } | undefined
            let blueskyParent: { uri: string; cid: string } | undefined
            let lensParent: string | undefined
            try {
                if (platform === 'x') {
                    if (sendData.replyTo?.x) {
                        throw new Error('Buffer X reply threads are not supported yet.')
                    }
                    await submitBufferThread({
                        posts: sendData.posts.map((post) => ({
                            content: post.content,
                            media: post.media.map((media) => ({
                                x: media.x ?? media.bsky ?? media.lens
                            }))
                        }))
                    })
                    postedCount = sendData.posts.length
                    status[platform] = { ok: true, postedCount }
                    return
                }
                for (const post of sendData.posts) {
                    if (platform === 'bsky') {
                        const result = await submitBlueskyPost({
                            content: post.content,
                            media: post.media,
                            reply: blueskyRoot && blueskyParent
                                ? { root: blueskyRoot, parent: blueskyParent }
                                : undefined
                        })
                        blueskyRoot = blueskyRoot ?? result
                        blueskyParent = result
                    } else if (platform === 'lens') {
                        if (postedCount > 0 && !lensParent) {
                            throw new Error('Lens confirmed the previous post but did not index it for threading. Check your Lens profile before retrying.')
                        }
                        const { submitLensPost } = await import('./lens')
                        const result = await submitLensPost({
                            content: post.content,
                            media: post.media,
                            replyTo: lensParent ?? (postedCount === 0 ? sendData.replyTo?.lens : undefined)
                        })
                        lensParent = result.id
                    }
                    postedCount++
                }
                status[platform] = { ok: true, postedCount }
            } catch (error) {
                try {
                    await restoreLocalPostingConnections(store)
                } catch (restoreError) {
                    console.error('Could not restore connections after posting:', restoreError)
                }
                status[platform] = {
                    ok: false,
                    postedCount,
                    message: error instanceof Error ? error.message : 'Thread posting failed.'
                }
            }
        }))

    const failed = Object.entries(status).filter(([, result]) => !result.ok)
    if (!failed.length) return { status }
    const successful = Object.entries(status).filter(([, result]) => result.ok)
    const message = failed.map(([platform, result]) => `${platform}: ${result.message}`).join('; ')
    return {
        error: true,
        partial: true,
        local: true,
        platforms: failed.map(([platform]) => platform),
        postedCount: Object.values(status).reduce((count, result) => count + (result.postedCount ?? 0), 0),
        successfulPlatforms: successful.map(([platform]) => platform),
        message,
        status
    }
}

export const deletePost = async ({
    store,
    postid
}: {
        store: IMainStore
    postid: string
}) => {
    try {
        const req = await fetchWAuth(store, `${API_BASE}/web3-post`, {
            method: 'DELETE',
            body: JSON.stringify({ postid })
        })
        if (!req.ok) throw new Error('Error deleting post' + req.statusText)
        return await req.json()
    } catch (e) {
        console.error('Delete Post: ', e)
        return null
    }
}

export const makeSendData = (
    {
        replyTo,
        postContent,
        postPlatforms,
        media,
        showError,
        maxCharCount,
        time
    }: {
        replyTo?: IReplyTo
            postContent: string,
            postPlatforms?: TPlatform[]
            media: Record<string, unknown>[]
            showError?: (message: string) => void
            maxCharCount: number
        time?: Date
    }
) => {

    if (!postContent) {
        showError && showError("Post must have some content");
        return;
    } else if (postContent.length > maxCharCount) {
        showError && showError(`Post cannot be longer than ${maxCharCount} characters`);
        return;
    }

    const sendData = {
        content: postContent,
        platforms: postPlatforms ? postPlatforms : undefined,
        media: media.map((media: Record<string, unknown>) => {
            const ret = {} as Record<string, unknown>
            if (media.lens) ret['lens'] = media.lens
            if (media.bsky) ret['bsky'] = media.bsky
            if (media.x) ret['x'] = media.x
            if (media.threads) ret['threads'] = media.threads
            if (media.farcaster) ret['farcaster'] = media.farcaster
            if (media.mastodon) ret['mastodon'] = media.mastodon
            return ret
        }),
    } as ISendPostData;

    if (replyTo) {
        sendData.replyTo = replyTo
    }

    if (time) {
        sendData.time = time.getTime()
    }

    return sendData
}

export const sendPost = async ({
    replyTo,
    postContent,
    isSendPost,
    postPlatforms,
    media,
    store,
    stackAlertSuccess,
    stackAlertWarning,
    showError,
    maxCharCount
}: {
    replyTo?: IReplyTo
        postContent: string
        maxCharCount: number
    isSendPost: Ref<boolean>
        postPlatforms: TPlatform[]
    media: Record<string, unknown>[]
    store: IMainStore
    stackAlertSuccess?: (message: string) => void,
    stackAlertWarning?: (message: string) => void,
    showError?: (message: string) => void
}) => {
    isSendPost.value = true;

    const sendData = makeSendData({
        replyTo,
        postContent,
        postPlatforms,
        media,
        showError,
        maxCharCount
    })

    if (!sendData) {
        isSendPost.value = false
        return
    }

    const result = await submitPost({
        store,
        sendData
    });

    isSendPost.value = false;

    if (result && !result.error) {
        stackAlertSuccess && stackAlertSuccess("Post sent!");
        const warnings = Object.values(result.status ?? {}).map((entry) => entry.message).filter(Boolean)
        if (warnings.length) stackAlertWarning && stackAlertWarning(warnings.join('; '))
    }
    else if (result && result.partial) {
        const failed = result.platforms.join(", ");
        const message = result.local
            ? `Post sent locally except ${failed}: ${result.message}`
            : "Post sent to all platforms except " + failed + "One retry will be attempted automatically.";
        const warnings = Object.values(result.status ?? {}).filter((entry) => entry.ok && entry.message).map((entry) => entry.message)
        stackAlertWarning && stackAlertWarning([message, ...warnings].join('; '));
    } else {
        showError && showError(result?.message ?? "Post failed to send to all platforms");
        return false;
    }
    return true
};

export const getScheduledPosts = async ({ store }: { store: IMainStore }) => {
    try {
        const req = await fetchWAuth(store, `${API_BASE}/web3-post/schedule?accountId=${store.userData.account}`)
        if (!req.ok) throw new Error('Error getting scheduled posts' + req.statusText)
        return (await req.json()).scheduledPosts
    } catch (e) {
        console.error('Get Scheduled Posts: ', e)
        return []
    }
}

export const getScheduledThreads = async ({ store }: { store: IMainStore }) => {
    try {
        const req = await fetchWAuth(store, `${API_BASE}/web3-post/schedule/thread?accountId=${store.userData.account}`)
        if (!req.ok) throw new Error('Error getting scheduled threads' + req.statusText)
        return (await req.json()).scheduledThreads
    } catch (e) {
        console.error('Get Scheduled Threads: ', e)
        return []
    }
}

export const deleteScheduledTask = async ({ store, taskId, isTread }: { store: IMainStore, taskId: string, isTread: boolean }) => {
    try {
        const thread = isTread ? '/thread' : ''
        const req = await fetchWAuth(store, `${API_BASE}/web3-post/schedule${thread}`, {
            body: JSON.stringify({ taskId }),
            method: 'DELETE'
        })
        if (!req.ok) throw new Error('Error deleting scheduled task' + req.statusText)
        return await req.json()
    } catch (e) {
        console.error('Delete Scheduled task: ', e)
        return null
    }
}

export const schedulePost = async (
    { store, sendData, isThread = false }:
        { store: IMainStore, sendData: ISendPostData | { posts: (ISendPostData | undefined)[]; platforms: TPlatform[]; time: number; replyTo?: IReplyTo } | undefined, isThread: boolean }) => {
    if (sendData?.platforms?.length && sendData.platforms.every((platform) => LOCAL_POSTING_PLATFORMS.includes(platform))) {
        return { ok: false, error: 'local-scheduling-unavailable' }
    }

    try {
        const req = await fetchWAuth(store, `${API_BASE}/web3-post/schedule${isThread ? '/thread' : ''}`, {
            body: JSON.stringify(sendData),
            method: 'POST'
        })
        if (!req.ok) {
            const data = await req.json()
            if (data?.message.toLowerCase().includes('balance') || data?.message.toLowerCase().includes('insufficient')) {
                return { ok: false, error: 'insufficient' }
            }
            return { ok: false, error: 'other' }
        } else {
            console.error('Error scheduling post' + req.statusText)
            return { ok: true }
        }
    } catch (e) {
        console.error('Schedule Post: ', e)
        return null
    }
}

export const postFrameAction = async (
    { store, sendData }: {
        store: IMainStore, sendData: {
            url: string
            castFid: number
            castHash: string
            inputText?: string
            buttonIndex?: number,
            state?: string
            txHash?: string
            action?: string;
            target?: string;
        }
    }) => {
    try {
        console.info('sendData', JSON.stringify(sendData));
        if (sendData?.action === 'post' && sendData?.target) {
            sendData.url = sendData.target;
        }

        const req = await fetchWAuth(store, `${API_BASE}/farcaster/frame-packet-action`, {
            body: JSON.stringify(sendData),
            method: 'POST'
        })

        if (!req.ok) {
            console.error('Error postFrameAction: ', req.statusText)
            return null
        }
        const json = await req.json();
        console.info('json', JSON.stringify(json));
        return json
    } catch (e) {
        console.error('postFrameAction: ', e)
        return null
    }
}

export const searchChannel = async (term: string) => {
    try {
        const req = await fetch(`${API_BASE}/farcaster/channels/search?q=${term}`)
        if (!req.ok) {
            console.error('Error searchChannel: ', req.statusText)
            return []
        }
        return await req.json()
    } catch (e) {
        console.error('Search Channel: ', e)
        return []
    }
}

export const getReposts = async ({
    store,
    postId
}: {
    store: IMainStore
    postId: string
}) => {
    try {
        const req = await fetchWAuth(store, `${API_BASE}/web3-repost/${postId}`)
        if (!req.ok) {
            console.error('Error getReposts: ', req.statusText)
            return []
        }
        return await req.json()
    } catch (e) {
        console.error('Get Reposts: ', e)
        return []
    }
}

export const sendRepost = async ({
    store,
    postId
}: {
    store: IMainStore
    postId: string
}) => {
    try {
        const req = await fetchWAuth(store, `${API_BASE}/web3-repost/${postId}`, {
            method: 'POST'
        })
        if (!req.ok) {
            console.error('Error sentRepost: ', req.statusText)
            return false
        }
        return true
    } catch (e) {
        console.error('Sent Repost: ', e)
        return false
    }
}

export const deleteRepost = async ({
    store,
    postId
}: {
    store: IMainStore
    postId: string
}) => {
    try {
        const req = await fetchWAuth(store, `${API_BASE}/web3-repost/${postId}`, {
            method: 'DELETE'
        })
        if (!req.ok) {
            console.error('Error deleteRepost: ', req.statusText)
            return false
        }
        return true
    } catch (e) {
        console.error('Delete Repost: ', e)
        return false
    }
}

export const getInitialFrame = async (url: string) => {
    const metas = await fetch(`${API_BASE}/posts/website-meta?url=${url}`)
    let metaTags = [] as any[]
    try {
        metaTags = (await metas.json())?.metaTags ?? []
    } catch (e) {
        console.error('Error getting initial frame: ', e)
    }
    const frameRes: any = {}
    const buttons: any = []
    metaTags.map((metaTag: any) => {
        const property = metaTag.property ?? metaTag.name
        const content = metaTag.content
        if (property === 'fc:frame') {
            frameRes.version = content
        } else if (property === 'fc:frame:image') {
            frameRes.imageUrl = content
        } else if (property === 'fc:frame:post_url') {
            frameRes.postUrl = content
        } else if (property === 'og:image' && !frameRes.imageUrl) {
            frameRes.imageUrl = content
        } else if (property === 'fc:frame:input:text') {
            frameRes.inputText = content
        } else if (property === 'fc:frame:state') {
            frameRes.state = content
        } else if (property?.startsWith('fc:frame:button')) {
            const tokens = property.split(':')
            const index = Number(tokens?.[3])
            const forthToken = tokens?.[4]?.trim()
            if (!buttons?.find((b: any) => b?.index === index)) {
                buttons[index] = { index, title: content, type: forthToken ?? 'post' }
            } else {
                if (forthToken === 'target') {
                    buttons[index] = { ...buttons[index], index: (index || undefined), target: content }
                } else if (forthToken === 'action') {
                    buttons[index] = { ...buttons[index], index: (index || undefined), type: content }
                } else if (forthToken === 'post_url') {
                    buttons[index] = { ...buttons[index], index: (index || undefined), postUrl: content }
                }
            }
        } else if (property?.startsWith('redirectUrl')) {
            frameRes.redirectUrl = content
        }
    })

    return {
        ...frameRes,
        buttons: buttons.filter((b: any) => b)
    }
}

export const sendThread = async ({
    replyTo,
    isSendPost,
    store,
    stackAlertSuccess,
    stackAlertWarning,
    showError,
    posts,
}: {
    replyTo?: IReplyTo
    isSendPost: Ref<boolean>
    store: IMainStore
    stackAlertSuccess?: (message: string) => void,
    stackAlertWarning?: (message: string) => void,
    showError?: (message: string) => void
    posts: {
        postContent: string
        maxCharCount: number
        media: Record<string, unknown>[]
        postPlatforms: TPlatform[]
    }[]
}) => {
    isSendPost.value = true;

    let index = 0;
    const sendDataPosts = posts.map((post) => {
        index++;
        return makeSendData({
            replyTo: index === 1 ? replyTo : undefined,
            postContent: post.postContent,
            media: post.media,
            showError,
            maxCharCount: post.maxCharCount
        })
    }) as ISendPostData[]


    if (!sendDataPosts.length || sendDataPosts.some((post) => !post)) {
        isSendPost.value = false
        return
    }
    const sendData = {
        posts: sendDataPosts,
        platforms: posts?.[0]?.postPlatforms,
        replyTo
    }

    const result = await submitThread({
        store,
        sendData
    });

    isSendPost.value = false;

    if (result && !result.error) {
        stackAlertSuccess && stackAlertSuccess("Thread sent!");
    } else if (result?.local && result.partial) {
        if (result.postedCount) {
            stackAlertWarning && stackAlertWarning(
                `Some thread entries were posted before an error. Do not retry the whole thread or you may duplicate those posts. ${result.message}`
            );
        } else {
            showError && showError(result.message ?? "The thread could not be posted.");
            return false;
        }
    }
    else if (result && result.partial) {
        const failed = result.platforms.join(", ");
        stackAlertWarning && stackAlertWarning("Thread sent to all platforms except " + failed + "One retry will be attempted automatically.");
    } else {
        showError && showError(result?.message ?? "Thread failed to send to all platforms");
        return false;
    }
    return true
};