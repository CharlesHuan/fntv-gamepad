import * as fs from 'fs';
import * as path from 'path';

function image(name: string): string {
    const file = path.join(__dirname, '../../../resource/tv-web/assets', name);
    const mime = name.endsWith('.webp') ? 'image/webp' : 'image/png';
    return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
}

export function tvPresentationAssets() {
    return {
        logo: image('ic_small_logo.webp'),
        categoryImages: {
            all: image('ic_home_all_type.png'),
            movie: image('ic_home_movies_type.png'),
            tv: image('ic_home_tv_type.png'),
            live: image('ic_home_iptv_type.png'),
            other: image('ic_home_other_type.png'),
        },
    };
}
