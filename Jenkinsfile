pipeline {
    agent any

    options {
        timestamps()
        disableConcurrentBuilds()
        timeout(time: 15, unit: 'MINUTES')
    }

    stages {
        stage('Install') {
            steps {
                sh 'npm ci --no-audit'
            }
        }

        stage('Typecheck') {
            steps {
                sh 'npm run typecheck'
            }
        }

        stage('Test') {
            steps {
                sh 'npm test'
            }
        }

        stage('Build') {
            steps {
                sh 'npm run build'
            }
        }

        stage('Security Bundle Check') {
            steps {
                sh '''
                    if grep -rnE "(STAC_API_KEY|CRJ_API_KEY|sk-[A-Za-z0-9]{16,}|trystac\\.com)" dist/; then
                        echo "ERRO: padrao proibido encontrado no bundle da extensao!"
                        exit 1
                    fi
                '''
            }
        }
    }

    post {
        always {
            archiveArtifacts artifacts: 'dist/**,*.vsix', allowEmptyArchive: true
        }
    }
}
