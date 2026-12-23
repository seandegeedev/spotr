export default definePrivateHandler(async event => (await useProgress(event)).overview())
